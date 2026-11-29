import { randomBytes } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { createPresignedPost } from '@aws-sdk/s3-presigned-post'
import {
  GetObjectCommand,
  ListObjectsV2Command,
  NoSuchKey,
  S3Client,
} from '@aws-sdk/client-s3'
import { signLocalUpload } from './localUpload'
import {
  LOCAL_UPLOAD_URL,
  MAX_UPLOAD_BYTES,
  UPLOAD_TTL_SECONDS,
  UPLOAD_TYPES,
  type UploadForm,
} from './galleryRules'

export * from './galleryRules'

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

export function newPhotoKey(
  contentType: string,
  now: Date = new Date(),
  rand: () => string = () => randomBytes(4).toString('hex'),
): string {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
  return `${stamp}-${rand()}.${UPLOAD_TYPES[contentType]}`
}

export interface Photo {
  body: Uint8Array | ReadableStream
  contentType: string
}

export interface PhotoStore {
  /** Photo keys, sorted by name. */
  list(): Promise<string[]>
  get(key: string): Promise<Photo | null>
  /** A signed form that lets a browser upload one file under `key`. */
  createUpload(key: string, contentType: string): Promise<UploadForm>
}

export function localStore(dir: string, secret: string): PhotoStore {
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
    async createUpload(key, contentType) {
      const expires = Date.now() + UPLOAD_TTL_SECONDS * 1000
      const token = await signLocalUpload({ key, contentType, expires }, secret)
      return { url: LOCAL_UPLOAD_URL, fields: { key, 'Content-Type': contentType, token } }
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
    async createUpload(key, contentType) {
      const { url, fields } = await createPresignedPost(client, {
        Bucket: bucket,
        Key: prefix + key,
        Fields: { 'Content-Type': contentType },
        Conditions: [
          ['content-length-range', 1, MAX_UPLOAD_BYTES],
          ['eq', '$Content-Type', contentType],
        ],
        Expires: UPLOAD_TTL_SECONDS,
      })
      return { url, fields }
    },
  }
}

export function localGalleryDir(env: Record<string, string | undefined> = process.env): string {
  return path.resolve(/*turbopackIgnore: true*/ process.cwd(), env.GALLERY_LOCAL_DIR || '.gallery')
}

/**
 * S3 when GALLERY_S3_BUCKET is set, otherwise the local folder
 * GALLERY_LOCAL_DIR (default ./.gallery) for dev and tests.
 */
export function getPhotoStore(env: Record<string, string | undefined> = process.env): PhotoStore {
  const bucket = env.GALLERY_S3_BUCKET
  if (!bucket) {
    return localStore(localGalleryDir(env), env.COOKIE_SECRET ?? '')
  }
  const accessKeyId = env.GALLERY_S3_ACCESS_KEY_ID
  const secretAccessKey = env.GALLERY_S3_SECRET_ACCESS_KEY
  const region = env.GALLERY_S3_REGION
  const missing = Object.entries({
    GALLERY_S3_ACCESS_KEY_ID: accessKeyId,
    GALLERY_S3_SECRET_ACCESS_KEY: secretAccessKey,
    GALLERY_S3_REGION: region,
  })
    .filter(([, v]) => !v)
    .map(([k]) => k)
  if (missing.length > 0) {
    throw new Error(`GALLERY_S3_BUCKET is set but ${missing.join(', ')} ${missing.length > 1 ? 'are' : 'is'} not`)
  }
  const client = new S3Client({
    region,
    credentials: { accessKeyId: accessKeyId!, secretAccessKey: secretAccessKey! },
  })
  return s3Store({ client, bucket, prefix: env.GALLERY_S3_PREFIX })
}
