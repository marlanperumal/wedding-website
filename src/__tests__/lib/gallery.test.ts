import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { NoSuchKey, S3Client } from '@aws-sdk/client-s3'
import {
  checkUpload,
  getPhotoStore,
  isValidPhotoKey,
  localStore,
  MAX_UPLOAD_BYTES,
  newPhotoKey,
  s3Store,
  UPLOAD_TTL_SECONDS,
} from '@/lib/gallery'
import { verifyLocalUpload } from '@/lib/localUpload'

describe('isValidPhotoKey', () => {
  it.each(['IMG_001.jpg', 'a.JPEG', 'b.png', 'c.webp'])('accepts %s', (k) => {
    expect(isValidPhotoKey(k)).toBe(true)
  })
  it.each(['', '../secret.jpg', 'a/b.jpg', 'a\\b.jpg', '.hidden.jpg', 'notes.txt', 'noext'])(
    'rejects %s',
    (k) => {
      expect(isValidPhotoKey(k)).toBe(false)
    },
  )
})

describe('localStore', () => {
  let dir: string
  beforeAll(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'gallery-'))
    await writeFile(path.join(dir, 'b.jpg'), 'bbb')
    await writeFile(path.join(dir, 'a.png'), 'aaa')
    await writeFile(path.join(dir, 'readme.txt'), 'x')
    await writeFile(path.join(dir, '.DS_Store'), 'x')
    await mkdir(path.join(dir, 'sub.jpg'))
  })
  afterAll(() => rm(dir, { recursive: true, force: true }))

  it('lists image files only, sorted by name', async () => {
    expect(await localStore(dir, 's').list()).toEqual(['a.png', 'b.jpg'])
  })

  it('returns an empty list when the folder does not exist', async () => {
    expect(await localStore(path.join(dir, 'missing'), 's').list()).toEqual([])
  })

  it('reads a photo with its content type', async () => {
    const photo = await localStore(dir, 's').get('b.jpg')
    expect(photo?.contentType).toBe('image/jpeg')
    expect(Buffer.from(photo!.body as Uint8Array).toString()).toBe('bbb')
  })

  it('returns null for a missing or invalid key', async () => {
    expect(await localStore(dir, 's').get('nope.jpg')).toBeNull()
    expect(await localStore(dir, 's').get('../b.jpg')).toBeNull()
  })
})

function fakeClient(handler: (input: Record<string, unknown>) => unknown) {
  const calls: Record<string, unknown>[] = []
  const client = {
    send: async (cmd: { input: Record<string, unknown> }) => {
      calls.push(cmd.input)
      return handler(cmd.input)
    },
  } as unknown as S3Client
  return { client, calls }
}

describe('s3Store', () => {
  it('lists across pages, strips the prefix and skips non-images', async () => {
    const { client, calls } = fakeClient((input) =>
      input.ContinuationToken
        ? { Contents: [{ Key: 'wedding/a.jpg' }] }
        : {
            Contents: [{ Key: 'wedding/c.jpg' }, { Key: 'wedding/notes.txt' }],
            NextContinuationToken: 't1',
          },
    )
    const keys = await s3Store({ client, bucket: 'bkt', prefix: 'wedding/' }).list()
    expect(keys).toEqual(['a.jpg', 'c.jpg'])
    expect(calls[0]).toMatchObject({ Bucket: 'bkt', Prefix: 'wedding/', Delimiter: '/' })
    expect(calls[1]).toMatchObject({ ContinuationToken: 't1' })
  })

  it('gets an object under the prefix', async () => {
    const stream = new ReadableStream()
    const { client, calls } = fakeClient(() => ({
      Body: { transformToWebStream: () => stream },
    }))
    const photo = await s3Store({ client, bucket: 'bkt', prefix: 'wedding/' }).get('a.jpg')
    expect(calls[0]).toEqual({ Bucket: 'bkt', Key: 'wedding/a.jpg' })
    expect(photo).toEqual({ body: stream, contentType: 'image/jpeg' })
  })

  it('returns null when the object does not exist', async () => {
    const { client } = fakeClient(() => {
      throw new NoSuchKey({ message: 'nope', $metadata: {} })
    })
    expect(await s3Store({ client, bucket: 'bkt' }).get('a.jpg')).toBeNull()
  })

  it('never calls S3 for an invalid key', async () => {
    const { client, calls } = fakeClient(() => ({}))
    expect(await s3Store({ client, bucket: 'bkt' }).get('../x.jpg')).toBeNull()
    expect(calls).toHaveLength(0)
  })
})

describe('getPhotoStore', () => {
  it('uses the local folder when no bucket is configured', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'gallery-'))
    await writeFile(path.join(dir, 'x.jpg'), 'x')
    expect(await getPhotoStore({ GALLERY_LOCAL_DIR: dir }).list()).toEqual(['x.jpg'])
    await rm(dir, { recursive: true, force: true })
  })
})

describe('newPhotoKey', () => {
  it('builds a time-ordered key with an extension from the type', () => {
    const key = newPhotoKey('image/jpeg', new Date('2026-11-29T10:22:33Z'), () => 'ab12cd34')
    expect(key).toBe('20261129T102233Z-ab12cd34.jpg')
    expect(isValidPhotoKey(key)).toBe(true)
    expect(newPhotoKey('image/webp', new Date('2026-11-29T10:22:33Z'), () => 'ab12cd34')).toMatch(/\.webp$/)
  })

  it('uses a random suffix by default', () => {
    expect(newPhotoKey('image/png')).toMatch(/^\d{8}T\d{6}Z-[0-9a-f]{8}\.png$/)
  })
})

describe('checkUpload', () => {
  const ok = { name: 'a.jpg', type: 'image/jpeg', size: 1024 * 1024 }
  it('accepts a normal photo', () => {
    expect(checkUpload(ok)).toBeNull()
  })
  it.each([
    ['a non-image', { ...ok, type: 'text/plain' }],
    ['an image type the gallery cannot show', { ...ok, type: 'image/heic' }],
    ['an empty file', { ...ok, size: 0 }],
    ['a file over 25 MB', { ...ok, size: MAX_UPLOAD_BYTES + 1 }],
  ])('rejects %s', (_label, file) => {
    expect(checkUpload(file)).toEqual(expect.any(String))
  })
})

describe('createUpload', () => {
  it('signs an S3 POST pinned to the key, type and size range', async () => {
    const client = new S3Client({
      region: 'af-south-1',
      credentials: { accessKeyId: 'AKIDTEST', secretAccessKey: 'secret' },
    })
    const form = await s3Store({ client, bucket: 'bkt', prefix: 'wedding/' }).createUpload(
      'x.jpg',
      'image/jpeg',
    )
    expect(form.url).toContain('bkt')
    expect(form.fields.key).toBe('wedding/x.jpg')
    expect(form.fields['Content-Type']).toBe('image/jpeg')
    const policy = JSON.parse(Buffer.from(form.fields.Policy, 'base64').toString())
    expect(policy.conditions).toContainEqual(['content-length-range', 1, MAX_UPLOAD_BYTES])
    expect(policy.conditions).toContainEqual(['eq', '$Content-Type', 'image/jpeg'])
    const expiresIn = (new Date(policy.expiration).getTime() - Date.now()) / 1000
    expect(expiresIn).toBeGreaterThan(UPLOAD_TTL_SECONDS - 10)
    expect(expiresIn).toBeLessThanOrEqual(UPLOAD_TTL_SECONDS)
  })

  it('points local uploads at the stand-in route with a verifiable token', async () => {
    const form = await localStore('/tmp/x', 'test-secret').createUpload('x.jpg', 'image/jpeg')
    expect(form.url).toBe('/api/gallery/upload')
    expect(form.fields.key).toBe('x.jpg')
    expect(form.fields['Content-Type']).toBe('image/jpeg')
    expect(await verifyLocalUpload(form.fields.token, 'test-secret')).toMatchObject({
      key: 'x.jpg',
      contentType: 'image/jpeg',
    })
  })
})

describe('getPhotoStore with a bucket', () => {
  it('names the S3 settings that are missing instead of guessing credentials', () => {
    expect(() =>
      getPhotoStore({ GALLERY_S3_BUCKET: 'bkt', GALLERY_S3_REGION: 'af-south-1', GALLERY_S3_ACCESS_KEY_ID: 'AKID' }),
    ).toThrow('GALLERY_S3_BUCKET is set but GALLERY_S3_SECRET_ACCESS_KEY is not')
  })

  it('builds an S3 store when everything is set', () => {
    expect(() =>
      getPhotoStore({
        GALLERY_S3_BUCKET: 'bkt',
        GALLERY_S3_REGION: 'af-south-1',
        GALLERY_S3_ACCESS_KEY_ID: 'AKID',
        GALLERY_S3_SECRET_ACCESS_KEY: 'secret',
      }),
    ).not.toThrow()
  })
})
