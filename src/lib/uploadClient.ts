import type { UploadForm } from './galleryRules'

/** POST a file to a signed upload form, reporting progress from 0 to 1. */
export function postForm(
  form: UploadForm,
  file: File,
  onProgress: (fraction: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const body = new FormData()
    for (const [k, v] of Object.entries(form.fields)) body.append(k, v)
    body.append('file', file) // S3 requires the file to be the last field

    const xhr = new XMLHttpRequest()
    xhr.open('POST', form.url)
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total)
    }
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(new Error(`Upload failed (${xhr.status})`))
    xhr.onerror = () => reject(new Error('Upload failed — check your connection'))
    xhr.send(body)
  })
}
