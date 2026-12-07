import { isIP } from "node:net";
import { timingSafeEqual } from "node:crypto";
import { ORPCError } from "@orpc/server";
import { eq, desc } from "drizzle-orm";
import { z } from "zod";
import { base } from "../__core/app";
import { auth } from "../auth";
import { db } from "../database";
import { audit, cards, session, user, userPermissions } from "../database/schema";
import { authed, currentAccount, currentSession, forbid, permitted } from "../middleware/session";
import {
  effectivePermissions,
  permissionKeys,
  primaryEmail,
  roleTemplate,
  type Permission,
} from "../../shared/permissions";
import { CARD_ID, DEFAULTS, ROLES } from "../../shared/fuel";

const username = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9._-]{2,40}$/, "Identifiant non valide.");
const password = z.string().min(12, "Utilisez au moins 12 caractères.").max(128);
const systemEmail = (name: string) => `${name.toLowerCase()}@fuel-stock.invalid`;
const userInfo = {
  id: user.id,
  name: user.name,
  role: user.role,
  enabled: user.enabled,
  createdAt: user.createdAt,
};
const attempts = new Map<string, { count: number; until: number }>();
function rate(key: string, limit: number) {
  const now = Date.now();
  if (attempts.size > 1000) for (const [k, v] of attempts) if (v.until <= now) attempts.delete(k);
  const last = attempts.get(key);
  if (last && last.until > now) {
    if (last.count >= limit)
      throw new ORPCError("TOO_MANY_REQUESTS", {
        message: "Trop de tentatives. Réessayez dans quelques minutes.",
      });
    last.count++;
  } else attempts.set(key, { count: 1, until: now + 5 * 60_000 });
}
export function auditRecord(
  actor: string,
  action: string,
  target: string,
  before?: unknown,
  after?: unknown,
  ip?: string | null,
) {
  return {
    id: crypto.randomUUID(),
    date: new Date().toISOString(),
    actor,
    action,
    target,
    before: before === undefined ? null : JSON.stringify(before),
    after: after === undefined ? null : JSON.stringify(after),
    ip: ip && isIP(ip) ? ip : null,
  };
}
const badCredentials = () =>
  new ORPCError("UNAUTHORIZED", { message: "Identifiant ou mot de passe incorrect." });
async function signIn(name: string, pwd: string, headers?: Headers) {
  const response = await auth.api.signInEmail({
    headers,
    body: { email: systemEmail(name), password: pwd, rememberMe: false },
    asResponse: true,
  });
  if (!response.ok) throw badCredentials();
  const token = response.headers.get("set-auth-token");
  const result = (await response.json()) as {
    user: { id: string; name: string; role: string; enabled: boolean };
  };
  if (!token || !result.user.enabled) throw badCredentials();
  const me = await currentAccount(result.user.id);
  if (!me) throw badCredentials();
  return { token, me };
}
const findAdmin = () =>
  db
    .select(userInfo)
    .from(user)
    .where(eq(user.email, systemEmail("ADMIN")))
    .get();
export const accounts = {
  status: base.handler(async ({ context }) => {
    const s = await currentSession(context.headers);
    return {
      needsSetup: (await findAdmin())?.role !== "admin",
      me: s?.user ?? null,
    };
  }),
  setup: base
    .input(z.object({ code: z.string().trim().max(128), password }))
    .handler(async ({ input }) => {
      rate("setup", 30);
      const key = process.env.FUEL_SETUP_KEY;
      const candidate = Buffer.from(input.code);
      const secret = key ? Buffer.from(key) : null;
      if (!secret || candidate.length !== secret.length || !timingSafeEqual(candidate, secret))
        throw new ORPCError("FORBIDDEN", { message: "Code d’activation incorrect." });
      const existing = await findAdmin();
      if (existing?.role === "admin")
        throw new ORPCError("CONFLICT", { message: "Le compte ADMIN est déjà activé." });
      let id = existing?.id;
      if (existing) {
        await signIn("ADMIN", input.password);
      } else {
        try {
          const result = await auth.api.signUpEmail({
            body: { name: "ADMIN", email: systemEmail("ADMIN"), password: input.password },
          });
          id = result.user.id;
        } catch {
          throw new ORPCError("CONFLICT", {
            message: "Activation déjà en cours. Veuillez réessayer.",
          });
        }
      }
      await db.transaction(async (tx) => {
        const current = await tx.select(userInfo).from(user).where(eq(user.id, id!)).get();
        if (current?.role === "admin")
          throw new ORPCError("CONFLICT", { message: "Le compte est déjà activé." });
        await tx.update(user).set({ role: "admin" }).where(eq(user.id, id!));
        await tx
          .insert(userPermissions)
          .values({ userId: id!, permissions: roleTemplate("admin") })
          .onConflictDoUpdate({
            target: userPermissions.userId,
            set: { permissions: roleTemplate("admin") },
          });
        await tx
          .insert(cards)
          .values({ id: CARD_ID, name: "Carte principale", ...DEFAULTS })
          .onConflictDoNothing();
        await tx
          .insert(audit)
          .values(
            auditRecord("ADMIN", "Activation du compte", "ADMIN", undefined, { role: "admin" }),
          );
      });
      return signIn("ADMIN", input.password);
    }),
  login: base
    .input(z.object({ name: username, password: z.string().min(1).max(128) }))
    .handler(async ({ input, context }) => {
      rate("login:global", 150);
      rate(`login:${input.name}`, 15);
      const result = await signIn(input.name, input.password, context.headers);
      attempts.delete(`login:${input.name}`);
      return result;
    }),
  logout: authed.handler(async ({ context }) => {
    await db.delete(session).where(eq(session.id, context.session.id));
    return { ok: true };
  }),
  password: authed
    .input(z.object({ current: z.string().min(1).max(128), next: password }))
    .handler(async ({ context, input }) => {
      rate(`password:${context.me.id}`, 15);
      try {
        await auth.api.changePassword({
          body: {
            currentPassword: input.current,
            newPassword: input.next,
            revokeOtherSessions: true,
          },
          headers: context.headers,
        });
        await db.delete(session).where(eq(session.userId, context.me.id));
      } catch {
        throw new ORPCError("BAD_REQUEST", {
          message: "Mot de passe actuel incorrect ou modification impossible.",
        });
      }
      await db
        .insert(audit)
        .values(auditRecord(context.me.name, "Changement de mot de passe", context.me.name));
      return { ok: true };
    }),
  list: permitted("users.manage", "permissions.manage").handler(async ({ context }) => {
    const rows = await db
      .select({ ...userInfo, email: user.email, permissions: userPermissions.permissions })
      .from(user)
      .leftJoin(userPermissions, eq(user.id, userPermissions.userId))
      .orderBy(user.name);
    return rows.map(({ email, permissions, ...row }) => ({
      ...row,
      primary: email === primaryEmail,
      permissions: context.me.permissions.includes("permissions.manage")
        ? effectivePermissions({ email, permissions, role: row.role })
        : null,
    }));
  }),
  permissions: permitted("permissions.manage")
    .input(
      z.object({
        id: z.string(),
        before: z.array(z.enum(permissionKeys)).max(permissionKeys.length),
        permissions: z.array(z.enum(permissionKeys)).max(permissionKeys.length),
      }),
    )
    .handler(({ context, input }) =>
      db.transaction(async (tx) => {
        const target = await tx
          .select({ ...userInfo, email: user.email, permissions: userPermissions.permissions })
          .from(user)
          .leftJoin(userPermissions, eq(user.id, userPermissions.userId))
          .where(eq(user.id, input.id))
          .get();
        if (!target) throw new ORPCError("NOT_FOUND");
        if (target.id === context.me.id && target.email !== primaryEmail) throw forbid();
        const before = effectivePermissions(target);
        if (before.join() !== permissionKeys.filter((key) => input.before.includes(key)).join())
          throw new ORPCError("CONFLICT", {
            message: "Les droits ont changé. Rouvrez la fiche avant de réessayer.",
          });
        const next: Permission[] = permissionKeys.filter(
          (key) =>
            input.permissions.includes(key) ||
            (target.email === primaryEmail && key === "permissions.manage"),
        );
        if (before.join() === next.join()) return { ok: true };
        await tx
          .insert(userPermissions)
          .values({ userId: target.id, permissions: next })
          .onConflictDoUpdate({ target: userPermissions.userId, set: { permissions: next } });
        await tx
          .insert(audit)
          .values(
            auditRecord(
              context.me.name,
              "Autorisations modifiées",
              target.name,
              { userId: target.id, permissions: before },
              { userId: target.id, actorId: context.me.id, permissions: next },
              context.session.ipAddress,
            ),
          );
        return { ok: true };
      }),
    ),
  history: permitted("audit.view").handler(() => db.select().from(audit).orderBy(desc(audit.date))),
  create: permitted("users.manage")
    .input(z.object({ name: username, password, role: z.enum(ROLES) }))
    .handler(async ({ context, input }) => {
      if (input.name === "ADMIN")
        throw new ORPCError("CONFLICT", { message: "Cet identifiant est réservé." });
      const initial = roleTemplate(input.role);
      if (
        !context.me.permissions.includes("permissions.manage") &&
        initial.some((key) => !context.me.permissions.includes(key))
      )
        throw forbid();
      let id: string;
      try {
        const r = await auth.api.signUpEmail({
          body: { email: systemEmail(input.name), name: input.name, password: input.password },
        });
        id = r.user.id;
      } catch {
        throw new ORPCError("CONFLICT", {
          message: "Identifiant déjà utilisé ou création impossible.",
        });
      }
      await db.transaction(async (tx) => {
        await tx.update(user).set({ role: input.role }).where(eq(user.id, id));
        await tx.insert(userPermissions).values({ userId: id, permissions: initial });
        await tx.delete(session).where(eq(session.userId, id));
        await tx.insert(audit).values(
          auditRecord(
            context.me.name,
            "Création utilisateur",
            input.name,
            undefined,
            {
              name: input.name,
              role: input.role,
              enabled: true,
              permissions: initial,
            },
            context.session.ipAddress,
          ),
        );
      });
      return { ok: true };
    }),
  update: permitted("users.manage")
    .input(
      z.object({
        id: z.string(),
        name: username.optional(),
        role: z.enum(ROLES),
        enabled: z.boolean(),
      }),
    )
    .handler(async ({ context, input }) => {
      await db.transaction(async (tx) => {
        const target = await tx
          .select({ ...userInfo, email: user.email })
          .from(user)
          .where(eq(user.id, input.id))
          .get();
        if (!target) throw new ORPCError("NOT_FOUND");
        if (
          target.email === systemEmail("ADMIN") ||
          target.name === "ADMIN" ||
          target.id === context.me.id
        )
          throw new ORPCError("FORBIDDEN", { message: "Ce compte ne peut pas être modifié ici." });
        const name = input.name ?? target.name;
        const renamed = name !== target.name;
        const role = input.role;
        const enabled = input.enabled;
        if (renamed) {
          if (name === "ADMIN")
            throw new ORPCError("CONFLICT", { message: "Cet identifiant est réservé." });
          const taken = await tx
            .select({ id: user.id })
            .from(user)
            .where(eq(user.email, systemEmail(name)))
            .get();
          if (taken && taken.id !== target.id)
            throw new ORPCError("CONFLICT", { message: "Cet identifiant est déjà utilisé." });
        }
        if (!renamed && role === target.role && enabled === target.enabled) return;
        const custom = await tx
          .select()
          .from(userPermissions)
          .where(eq(userPermissions.userId, target.id))
          .get();
        const preserved = effectivePermissions({
          ...target,
          permissions: custom?.permissions ?? null,
        });
        if (
          !context.me.permissions.includes("permissions.manage") &&
          preserved.some((key) => !context.me.permissions.includes(key))
        )
          throw forbid();
        if (role !== target.role && !custom)
          await tx.insert(userPermissions).values({ userId: target.id, permissions: preserved });
        await tx
          .update(user)
          .set({ role, enabled, ...(renamed ? { name, email: systemEmail(name) } : {}) })
          .where(eq(user.id, target.id));
        await tx.delete(session).where(eq(session.userId, target.id));
        await tx
          .insert(audit)
          .values(
            auditRecord(
              context.me.name,
              renamed ? "Modification de l’identifiant" : "Modification utilisateur",
              target.name,
              { name: target.name, role: target.role, enabled: target.enabled },
              { name, role, enabled },
              context.session.ipAddress,
            ),
          );
      });
      return { ok: true };
    }),
};
