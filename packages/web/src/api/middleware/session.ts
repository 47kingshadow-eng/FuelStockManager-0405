import { ORPCError } from "@orpc/server";
import { eq } from "drizzle-orm";
import { effectivePermissions, type Permission } from "../../shared/permissions";
import { base } from "../__core/app";
import { auth } from "../auth";
import { db } from "../database";
import { user, userPermissions } from "../database/schema";

export const currentAccount = async (id: string) => {
  const account = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      enabled: user.enabled,
      permissions: userPermissions.permissions,
    })
    .from(user)
    .leftJoin(userPermissions, eq(userPermissions.userId, user.id))
    .where(eq(user.id, id))
    .get();
  return account?.enabled
    ? {
        id: account.id,
        name: account.name,
        role: account.role,
        permissions: effectivePermissions(account),
      }
    : null;
};
export const currentSession = async (headers: Headers) => {
  const value = await auth.api.getSession({ headers, query: { disableCookieCache: true } });
  if (!value) return null;
  const account = await currentAccount(value.user.id);
  return account ? { user: account, session: value.session } : null;
};
export const authed = base.use(async ({ context, next }) => {
  const identity = await currentSession(context.headers);
  if (!identity) throw new ORPCError("UNAUTHORIZED", { message: "Connectez-vous pour continuer." });
  return next({ context: { me: identity.user, session: identity.session } });
});
export const forbid = () =>
  new ORPCError("FORBIDDEN", { message: "Vous n’avez pas l’autorisation nécessaire." });
export function requireAny(me: { permissions: Permission[] }, ...permissions: Permission[]) {
  if (!permissions.some((p) => me.permissions.includes(p))) throw forbid();
}
export const permitted = (...permissions: Permission[]) =>
  authed.use(async ({ context, next }) => {
    requireAny(context.me, ...permissions);
    return next();
  });
