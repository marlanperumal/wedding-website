import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { NoSuchKey, S3Client } from '@aws-sdk/client-s3'
import { getPhotoStore, isValidPhotoKey, localStore, s3Store } from '@/lib/gallery'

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
    expect(await localStore(dir).list()).toEqual(['a.png', 'b.jpg'])
  })

  it('returns an empty list when the folder does not exist', async () => {
    expect(await localStore(path.join(dir, 'missing')).list()).toEqual([])
  })

  it('reads a photo with its content type', async () => {
    const photo = await localStore(dir).get('b.jpg')
    expect(photo?.contentType).toBe('image/jpeg')
    expect(Buffer.from(photo!.body as Uint8Array).toString()).toBe('bbb')
  })

  it('returns null for a missing or invalid key', async () => {
    expect(await localStore(dir).get('nope.jpg')).toBeNull()
    expect(await localStore(dir).get('../b.jpg')).toBeNull()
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
