import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { ORPCError } from "@orpc/server";
import type { ReceiptMime } from "../../shared/receipts";

const config = () => {
  const { S3_BUCKET, S3_ENDPOINT, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY } = process.env;
  if (!S3_BUCKET || !S3_ENDPOINT || !S3_ACCESS_KEY_ID || !S3_SECRET_ACCESS_KEY)
    throw new ORPCError("SERVICE_UNAVAILABLE", {
      message: "Le stockage des justificatifs est indisponible.",
    });
  return { S3_BUCKET, S3_ENDPOINT, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY };
};
let instance: S3Client | undefined;
const store = () => {
  const c = config();
  instance ??= new S3Client({
    endpoint: c.S3_ENDPOINT,
    region: "auto",
    credentials: { accessKeyId: c.S3_ACCESS_KEY_ID, secretAccessKey: c.S3_SECRET_ACCESS_KEY },
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    maxAttempts: 2,
  });
  return { s3: instance, Bucket: c.S3_BUCKET };
};
const prefixes = {
  "application/pdf": [37, 80, 68, 70, 45],
  "image/jpeg": [255, 216, 255],
  "image/png": [137, 80, 78, 71, 13, 10, 26, 10],
};
const badFile = () =>
  new ORPCError("BAD_REQUEST", {
    message: "Le fichier reçu ne correspond pas au format ou à la taille annoncés.",
  });
export async function createUploadUrl(
  Key: string,
  ContentType: ReceiptMime,
  ContentLength: number,
) {
  const { s3, Bucket } = store();
  return getSignedUrl(s3, new PutObjectCommand({ Bucket, Key, ContentType, ContentLength }), {
    expiresIn: 300,
    signableHeaders: new Set(["content-type", "content-length"]),
  });
}
export async function storeVerifiedReceipt(
  stage: string,
  final: string,
  mime: ReceiptMime,
  size: number,
) {
  const { s3, Bucket } = store();
  let object;
  try {
    object = await s3.send(new GetObjectCommand({ Bucket, Key: stage }));
  } catch (e) {
    if (e instanceof Error && (e.name === "NoSuchKey" || e.name === "NotFound"))
      throw new ORPCError("BAD_REQUEST", {
        message: "Transfert introuvable. Réimportez le fichier.",
      });
    throw new ORPCError("SERVICE_UNAVAILABLE", {
      message: "Le fichier ne peut pas être vérifié pour le moment.",
    });
  }
  if (!object.Body || object.ContentLength !== size || object.ContentType !== mime) {
    (object.Body as { destroy?: () => void } | undefined)?.destroy?.();
    throw badFile();
  }
  const bytes = await object.Body.transformToByteArray();
  if (bytes.length !== size || !prefixes[mime].every((byte, i) => bytes[i] === byte))
    throw badFile();
  // The final key never receives a browser PUT URL; only the bytes we validated are saved.
  await s3.send(
    new PutObjectCommand({
      Bucket,
      Key: final,
      Body: bytes,
      ContentType: mime,
      CacheControl: "private, no-store",
    }),
  );
}
export async function removeReceiptObject(Key: string) {
  const { s3, Bucket } = store();
  await s3.send(new DeleteObjectCommand({ Bucket, Key }), {
    abortSignal: AbortSignal.timeout(8_000),
  });
}
export async function deleteReceiptObject(Key: string) {
  await removeReceiptObject(Key).catch(() => {});
}
export async function createReadUrl(
  Key: string,
  filename: string,
  mime: string,
  download: boolean,
) {
  const { s3, Bucket } = store();
  const ascii = filename.replace(/[^a-zA-Z0-9._ -]/g, "_");
  const encoded = encodeURIComponent(filename).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16)}`,
  );
  return getSignedUrl(
    s3,
    new GetObjectCommand({
      Bucket,
      Key,
      ResponseContentType: mime,
      ResponseCacheControl: "private, no-store",
      ResponseContentDisposition: `${download ? "attachment" : "inline"}; filename="${ascii}"; filename*=UTF-8''${encoded}`,
    }),
    { expiresIn: 90 },
  );
}
