// Upload rules shared by the server and the browser: no server-only imports here.

/** Types guests may upload (the ones the gallery can display), with the extension each is saved under. */
export const UPLOAD_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/gif': 'gif',
}
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024
export const MAX_FILES_PER_REQUEST = 20
export const UPLOAD_TTL_SECONDS = 300
export const LOCAL_UPLOAD_URL = '/api/gallery/upload'

export interface FileMeta {
  name: string
  type: string
  size: number
}

export function checkUpload(file: FileMeta): string | null {
  if (!UPLOAD_TYPES[file.type]) return 'Only JPEG, PNG, WebP, AVIF or GIF photos can be shared.'
  if (file.size < 1) return 'This file is empty.'
  if (file.size > MAX_UPLOAD_BYTES) return 'This photo is over 25 MB.'
  return null
}

export interface UploadForm {
  url: string
  fields: Record<string, string>
}
