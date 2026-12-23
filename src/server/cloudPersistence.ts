import fs from 'fs';
import path from 'path';
import { get as blobGet, put as blobPut } from '@vercel/blob';

const BLOB_PREFIX = 'edu-hoainhon-v1';

export function isCloudBlobEnabled(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim());
}

export async function readCloudText(relativeKey: string): Promise<string | null> {
  if (!isCloudBlobEnabled()) return null;
  try {
    const pathname = `${BLOB_PREFIX}/${relativeKey.replace(/^\/+/, '')}`;
    const res = await blobGet(pathname, { access: 'private' });
    if (!res || res.statusCode !== 200 || !res.stream) return null;
    const text = await new Response(res.stream).text();
    return text;
  } catch {
    return null;
  }
}

export async function readCloudBuffer(relativeKey: string): Promise<Buffer | null> {
  if (!isCloudBlobEnabled()) return null;
  try {
    const pathname = `${BLOB_PREFIX}/${relativeKey.replace(/^\/+/, '')}`;
    const res = await blobGet(pathname, { access: 'private' });
    if (!res || res.statusCode !== 200 || !res.stream) return null;
    const arr = await new Response(res.stream).arrayBuffer();
    return Buffer.from(arr);
  } catch {
    return null;
  }
}

export async function writeCloudText(
  relativeKey: string,
  content: string,
  contentType = 'application/json; charset=utf-8'
): Promise<boolean> {
  if (!isCloudBlobEnabled()) return false;
  try {
    const pathname = `${BLOB_PREFIX}/${relativeKey.replace(/^\/+/, '')}`;
    await blobPut(pathname, content, {
      access: 'private',
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType,
    });
    return true;
  } catch (err) {
    console.warn(`[CloudBlob] writeCloudText(${relativeKey}) failed:`, err instanceof Error ? err.message : err);
    return false;
  }
}

export async function writeCloudBuffer(
  relativeKey: string,
  buf: Buffer,
  contentType = 'application/octet-stream'
): Promise<boolean> {
  if (!isCloudBlobEnabled()) return false;
  try {
    const pathname = `${BLOB_PREFIX}/${relativeKey.replace(/^\/+/, '')}`;
    await blobPut(pathname, buf, {
      access: 'private',
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType,
    });
    return true;
  } catch (err) {
    console.warn(`[CloudBlob] writeCloudBuffer(${relativeKey}) failed:`, err instanceof Error ? err.message : err);
    return false;
  }
}

/**
 * Ensures a local disk file exists by pulling from private Vercel Blob if missing locally.
 */
export async function ensureLocalFileFromCloud(localPath: string, relativeKey: string): Promise<boolean> {
  if (fs.existsSync(localPath)) return true;
  if (!isCloudBlobEnabled()) return false;
  const buf = await readCloudBuffer(relativeKey);
  if (!buf) return false;
  fs.mkdirSync(path.dirname(localPath), { recursive: true });
  fs.writeFileSync(localPath, buf);
  return true;
}
