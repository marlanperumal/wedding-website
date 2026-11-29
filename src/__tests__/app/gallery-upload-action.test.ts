import { describe, it, expect, beforeEach } from 'vitest'
import { requestUploads } from '@/app/(site)/gallery/upload/actions'

const photo = { name: 'a.jpg', type: 'image/jpeg', size: 1000 }

beforeEach(() => {
  delete process.env.GALLERY_S3_BUCKET
  process.env.COOKIE_SECRET = 'test-secret'
})

describe('requestUploads', () => {
  it('returns one signed form per accepted file and an error per rejected one', async () => {
    const res = await requestUploads([photo, { ...photo, type: 'text/plain' }])
    if (!('results' in res)) throw new Error('expected results')
    expect(res.results[0]).toMatchObject({ form: { url: '/api/gallery/upload' } })
    expect(res.results[1]).toEqual({ error: expect.any(String) })
  })

  it('gives every file its own new name', async () => {
    const res = await requestUploads([photo, photo])
    if (!('results' in res)) throw new Error('expected results')
    const keys = res.results.map((r) => ('form' in r ? r.form.fields.key : null))
    expect(keys[0]).not.toBe(keys[1])
  })

  it('rejects more than 20 files, none, or a malformed request as a whole', async () => {
    expect(await requestUploads(Array(21).fill(photo))).toEqual({ error: expect.any(String) })
    expect(await requestUploads([])).toEqual({ error: expect.any(String) })
    expect(await requestUploads('nope')).toEqual({ error: expect.any(String) })
  })
})
