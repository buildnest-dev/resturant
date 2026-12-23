/** Menu photos. The database keeps one `files` row per object; the bytes live in the bucket. */
import { DeleteObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

export interface Blobs {
  put(key: string, body: Uint8Array, contentType: string): Promise<void>;
  delete(key: string): Promise<void>;
  publicUrl(key: string): string;
}

const BUCKET = 'menu-photos';

/** Neon Object Storage; credentials and region come from the AWS_* variables. */
export function neonBlobs(): Blobs {
  const endpoint = process.env.AWS_ENDPOINT_URL_S3;
  if (!endpoint) throw new Error('AWS_ENDPOINT_URL_S3 is not set.');
  const s3 = new S3Client({ forcePathStyle: true, endpoint, region: process.env.AWS_REGION });
  return {
    async put(key, body, contentType) {
      await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: key, Body: body, ContentType: contentType, CacheControl: 'public, max-age=31536000, immutable' }));
    },
    async delete(key) {
      await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key }));
    },
    publicUrl: (key) => `${endpoint.replace(/\/$/, '')}/${BUCKET}/${key}`,
  };
}

export function memoryBlobs(): Blobs & { objects: Map<string, Uint8Array> } {
  const objects = new Map<string, Uint8Array>();
  return {
    objects,
    put: async (key, body) => void objects.set(key, body),
    delete: async (key) => void objects.delete(key),
    publicUrl: (key) => `memory://${key}`,
  };
}
