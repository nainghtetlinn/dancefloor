import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

interface StorageConfig {
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
}

function getStorageConfig(): StorageConfig {
  const endpoint = process.env.AWS_ENDPOINT_URL_S3;
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;
  const region = process.env.AWS_REGION || "us-east-2";
  const bucket = process.env.NEON_STORAGE_BUCKET;

  const missing: string[] = [];
  if (!endpoint) missing.push("AWS_ENDPOINT_URL_S3");
  if (!accessKeyId) missing.push("AWS_ACCESS_KEY_ID");
  if (!secretAccessKey) missing.push("AWS_SECRET_ACCESS_KEY");
  if (!bucket) missing.push("NEON_STORAGE_BUCKET");

  if (missing.length > 0) {
    throw new Error(
      `Missing Neon Object Storage environment variables: ${missing.join(", ")}`,
    );
  }

  return {
    endpoint: endpoint!.replace(/\/+$/, ""),
    region,
    accessKeyId: accessKeyId!,
    secretAccessKey: secretAccessKey!,
    bucket: bucket!,
  };
}

let cachedClient: { key: string; client: S3Client } | null = null;

function getS3Client(config: StorageConfig): S3Client {
  const cacheKey = `${config.endpoint}|${config.region}|${config.accessKeyId}`;
  if (cachedClient && cachedClient.key === cacheKey) {
    return cachedClient.client;
  }

  const client = new S3Client({
    endpoint: config.endpoint,
    region: config.region,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
    forcePathStyle: true,
    requestChecksumCalculation: "WHEN_REQUIRED",
  });

  cachedClient = { key: cacheKey, client };
  return client;
}

export function getPublicObjectUrl(key: string): string {
  const config = getStorageConfig();
  const normalizedKey = key.replace(/^\/+/, "");
  return `${config.endpoint}/${config.bucket}/${normalizedKey}`;
}

export async function createPresignedPutUrl(params: {
  key: string;
  contentType: string;
  expiresIn?: number;
}): Promise<{ uploadUrl: string; publicUrl: string }> {
  const config = getStorageConfig();
  const client = getS3Client(config);

  const command = new PutObjectCommand({
    Bucket: config.bucket,
    Key: params.key,
    ContentType: params.contentType,
  });

  const uploadUrl = await getSignedUrl(client, command, {
    expiresIn: params.expiresIn ?? 300,
  });

  return {
    uploadUrl,
    publicUrl: getPublicObjectUrl(params.key),
  };
}
