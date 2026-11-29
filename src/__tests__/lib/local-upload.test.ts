import { describe, it, expect } from 'vitest'
import { signLocalUpload, verifyLocalUpload } from '@/lib/localUpload'

const payload = { key: 'x.jpg', contentType: 'image/jpeg', expires: 2_000 }

describe('local upload tokens', () => {
  it('round-trips before expiry', async () => {
    const token = await signLocalUpload(payload, 's')
    expect(await verifyLocalUpload(token, 's', 1_000)).toEqual(payload)
  })

  it('rejects an expired token', async () => {
    const token = await signLocalUpload(payload, 's')
    expect(await verifyLocalUpload(token, 's', 2_001)).toBeNull()
  })

  it('rejects a token signed with another secret or altered', async () => {
    const token = await signLocalUpload(payload, 's')
    expect(await verifyLocalUpload(token, 'other', 1_000)).toBeNull()
    expect(await verifyLocalUpload('x' + token, 's', 1_000)).toBeNull()
    expect(await verifyLocalUpload('garbage', 's', 1_000)).toBeNull()
  })
})
