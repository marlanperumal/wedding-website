import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import {
  GetObjectCommand,
  ListObjectsV2Command,
  NoSuchKey,
  S3Client,
} from '@aws-sdk/client-s3'

const CONTENT_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
}

export function contentTypeFor(key: string): string | null {
  return CONTENT_TYPES[path.extname(key).toLowerCase()] ?? null
}

/** A photo key is a bare image file name: no folders, no hidden files. */
export function isValidPhotoKey(key: string): boolean {
  return (
    key.length > 0 &&
    !key.includes('/') &&
    !key.includes('\\') &&
    !key.startsWith('.') &&
    contentTypeFor(key) !== null
  )
}

export interface Photo {
  body: Uint8Array | ReadableStream
  contentType: string
}

export interface PhotoStore {
  /** Photo keys, sorted by name. */
  list(): Promise<string[]>
  get(key: string): Promise<Photo | null>
}

export function localStore(dir: string): PhotoStore {
  return {
    async list() {
      try {
        const entries = await readdir(dir, { withFileTypes: true })
        return entries
          .filter((e) => e.isFile() && isValidPhotoKey(e.name))
          .map((e) => e.name)
          .sort()
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') return []
        throw err
      }
    },
    async get(key) {
      if (!isValidPhotoKey(key)) return null
      try {
        const body = await readFile(path.join(/*turbopackIgnore: true*/ dir, key))
        return { body: new Uint8Array(body), contentType: contentTypeFor(key)! }
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null
        throw err
      }
    },
  }
}

export function s3Store({
  client,
  bucket,
  prefix = '',
}: {
  client: S3Client
  bucket: string
  prefix?: string
}): PhotoStore {
  return {
    async list() {
      const keys: string[] = []
      let token: string | undefined
      do {
        const res = await client.send(
          new ListObjectsV2Command({
            Bucket: bucket,
            Prefix: prefix,
            Delimiter: '/',
            ContinuationToken: token,
          }),
        )
        for (const obj of res.Contents ?? []) {
          const name = obj.Key?.slice(prefix.length)
          if (name && isValidPhotoKey(name)) keys.push(name)
        }
        token = res.NextContinuationToken
      } while (token)
      return keys.sort()
    },
    async get(key) {
      if (!isValidPhotoKey(key)) return null
      try {
        const res = await client.send(
          new GetObjectCommand({ Bucket: bucket, Key: prefix + key }),
        )
        if (!res.Body) return null
        return { body: res.Body.transformToWebStream(), contentType: contentTypeFor(key)! }
      } catch (err) {
        if (err instanceof NoSuchKey) return null
        throw err
      }
    },
  }
}

/**
 * S3 when GALLERY_S3_BUCKET is set, otherwise the local folder
 * GALLERY_LOCAL_DIR (default ./.gallery) for dev and tests.
 */
export function getPhotoStore(env: Record<string, string | undefined> = process.env): PhotoStore {
  const bucket = env.GALLERY_S3_BUCKET
  if (!bucket) {
    return localStore(path.resolve(/*turbopackIgnore: true*/ process.cwd(), env.GALLERY_LOCAL_DIR || '.gallery'))
  }
  const accessKeyId = env.GALLERY_S3_ACCESS_KEY_ID
  const secretAccessKey = env.GALLERY_S3_SECRET_ACCESS_KEY
  const client = new S3Client({
    region: env.GALLERY_S3_REGION,
    credentials:
      accessKeyId && secretAccessKey ? { accessKeyId, secretAccessKey } : undefined,
  })
  return s3Store({ client, bucket, prefix: env.GALLERY_S3_PREFIX })
}
