import { CreateBucketCommand, GetObjectCommand, HeadBucketCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "@/lib/env";

let client: S3Client | undefined;
let presignClient: S3Client | undefined;
let bucketReady: Promise<void> | undefined;

function makeClient(endpoint: string | undefined) {
  const e = env();
  return new S3Client({
    region: e.S3_REGION,
    endpoint,
    forcePathStyle: e.S3_FORCE_PATH_STYLE,
    credentials: e.S3_ACCESS_KEY_ID && e.S3_SECRET_ACCESS_KEY ? { accessKeyId: e.S3_ACCESS_KEY_ID, secretAccessKey: e.S3_SECRET_ACCESS_KEY } : undefined,
  });
}

function s3() {
  return (client ??= makeClient(env().S3_ENDPOINT));
}

/** Signed URLs must use an endpoint reachable by the browser (S3_PUBLIC_ENDPOINT in Docker). */
function presigner() {
  return (presignClient ??= makeClient(env().S3_PUBLIC_ENDPOINT ?? env().S3_ENDPOINT));
}

export async function ensureBucket() {
  bucketReady ??= (async () => {
    const Bucket = env().S3_BUCKET;
    try {
      await s3().send(new HeadBucketCommand({ Bucket }));
    } catch {
      await s3().send(new CreateBucketCommand({ Bucket })).catch((err: { name?: string }) => {
        if (err?.name !== "BucketAlreadyOwnedByYou" && err?.name !== "BucketAlreadyExists") throw err;
      });
    }
  })().catch((err) => {
    bucketReady = undefined;
    throw err;
  });
  return bucketReady;
}

export async function putObject(key: string, body: Buffer, contentType: string) {
  await ensureBucket();
  await s3().send(new PutObjectCommand({ Bucket: env().S3_BUCKET, Key: key, Body: body, ContentType: contentType, ServerSideEncryption: undefined }));
}

export async function getObjectBuffer(key: string): Promise<Buffer> {
  const res = await s3().send(new GetObjectCommand({ Bucket: env().S3_BUCKET, Key: key }));
  const bytes = await res.Body!.transformToByteArray();
  return Buffer.from(bytes);
}

/** Short-lived signed download URL with a forced attachment disposition. */
export async function signedDownloadUrl(key: string, fileName: string, expiresIn = 300) {
  const safeName = fileName.replace(/[^\w.\- ]+/g, "_");
  return getSignedUrl(
    presigner(),
    new GetObjectCommand({ Bucket: env().S3_BUCKET, Key: key, ResponseContentDisposition: `attachment; filename="${safeName}"` }),
    { expiresIn },
  );
}

export async function storageHealthy(): Promise<boolean> {
  try {
    await ensureBucket();
    return true;
  } catch {
    return false;
  }
}
