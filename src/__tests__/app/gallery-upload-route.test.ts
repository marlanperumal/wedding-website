import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { POST } from '@/app/api/gallery/upload/route'
import { localStore, MAX_UPLOAD_BYTES, type UploadForm } from '@/lib/gallery'

let dir: string

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'gallery-upload-'))
  process.env.GALLERY_LOCAL_DIR = dir
  process.env.COOKIE_SECRET = 'test-secret'
  delete process.env.GALLERY_S3_BUCKET
})
afterEach(() => rm(dir, { recursive: true, force: true }))

const form = (key = 'x.jpg', type = 'image/jpeg') =>
  localStore(dir, 'test-secret').createUpload(key, type)

function post(f: UploadForm, content: string | Uint8Array<ArrayBuffer> = 'photo-bytes', override: Record<string, string> = {}) {
  const body = new FormData()
  for (const [k, v] of Object.entries({ ...f.fields, ...override })) body.append(k, v)
  body.append('file', new Blob([content]))
  return POST(new Request('http://localhost/api/gallery/upload', { method: 'POST', body }))
}

describe('POST /api/gallery/upload (local stand-in for S3)', () => {
  it('saves a correctly signed upload', async () => {
    const res = await post(await form())
    expect(res.status).toBe(204)
    expect(await readFile(path.join(dir, 'x.jpg'), 'utf8')).toBe('photo-bytes')
  })

  it('rejects a bad token', async () => {
    expect((await post(await form(), 'x', { token: 'forged' })).status).toBe(403)
  })

  it('rejects a key or content type changed after signing', async () => {
    expect((await post(await form(), 'x', { key: 'other.jpg' })).status).toBe(403)
    expect((await post(await form(), 'x', { 'Content-Type': 'image/png' })).status).toBe(403)
  })

  it('rejects an empty file or one over the size limit', async () => {
    expect((await post(await form(), '')).status).toBe(400)
    expect((await post(await form(), new Uint8Array(MAX_UPLOAD_BYTES + 1))).status).toBe(400)
  })

  it('refuses to overwrite an existing photo when a form is replayed', async () => {
    const f = await form()
    await post(f, 'first')
    expect((await post(f, 'second')).status).toBe(409)
    expect(await readFile(path.join(dir, 'x.jpg'), 'utf8')).toBe('first')
  })

  it('is switched off when a real bucket is configured', async () => {
    const f = await form()
    process.env.GALLERY_S3_BUCKET = 'bkt'
    expect((await post(f)).status).toBe(404)
  })
})
