import { signValue, verifyValue } from './cookies'

export interface LocalUploadPayload {
  key: string
  contentType: string
  /** Expiry as milliseconds since the epoch. */
  expires: number
}

export async function signLocalUpload(p: LocalUploadPayload, secret: string): Promise<string> {
  return signValue(Buffer.from(JSON.stringify(p)).toString('base64url'), secret)
}

export async function verifyLocalUpload(
  token: string,
  secret: string,
  nowMs: number = Date.now(),
): Promise<LocalUploadPayload | null> {
  const value = await verifyValue(token, secret)
  if (!value) return null
  const p = JSON.parse(Buffer.from(value, 'base64url').toString()) as LocalUploadPayload
  return nowMs <= p.expires ? p : null
}
