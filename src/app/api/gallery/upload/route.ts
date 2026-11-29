import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { isValidPhotoKey, localGalleryDir, MAX_UPLOAD_BYTES } from '@/lib/gallery'
import { verifyLocalUpload } from '@/lib/localUpload'

/**
 * Local-dev stand-in for an S3 presigned POST: accepts the form fields that
 * localStore().createUpload() signs. Disabled whenever a real bucket is set.
 */
export async function POST(request: Request) {
  if (process.env.GALLERY_S3_BUCKET) return new Response('Not found', { status: 404 })

  const form = await request.formData()
  const key = form.get('key')
  const contentType = form.get('Content-Type')
  const token = form.get('token')
  const file = form.get('file')

  const signed =
    typeof token === 'string' ? await verifyLocalUpload(token, process.env.COOKIE_SECRET ?? '') : null
  if (!signed || signed.key !== key || signed.contentType !== contentType || !isValidPhotoKey(signed.key)) {
    return new Response('Forbidden', { status: 403 })
  }
  if (!(file instanceof Blob) || file.size < 1 || file.size > MAX_UPLOAD_BYTES) {
    return new Response('File must be between 1 byte and 25 MB', { status: 400 })
  }

  const dir = localGalleryDir()
  await mkdir(dir, { recursive: true })
  try {
    await writeFile(
      path.join(/*turbopackIgnore: true*/ dir, signed.key),
      new Uint8Array(await file.arrayBuffer()),
      { flag: 'wx' },
    )
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'EEXIST') {
      return new Response('Already uploaded', { status: 409 })
    }
    throw err
  }
  return new Response(null, { status: 204 })
}
