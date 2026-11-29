'use server'
import { z } from 'zod'
import {
  checkUpload,
  getPhotoStore,
  MAX_FILES_PER_REQUEST,
  newPhotoKey,
  type UploadForm,
} from '@/lib/gallery'

const filesSchema = z
  .array(z.object({ name: z.string(), type: z.string(), size: z.number() }))
  .min(1)
  .max(MAX_FILES_PER_REQUEST)

export type UploadResult = { form: UploadForm } | { error: string }

export async function requestUploads(
  files: unknown,
): Promise<{ results: UploadResult[] } | { error: string }> {
  const parsed = filesSchema.safeParse(files)
  if (!parsed.success) {
    return { error: `Choose between 1 and ${MAX_FILES_PER_REQUEST} photos at a time.` }
  }
  const store = getPhotoStore()
  const results = await Promise.all(
    parsed.data.map(async (file): Promise<UploadResult> => {
      const error = checkUpload(file)
      if (error) return { error }
      return { form: await store.createUpload(newPhotoKey(file.type), file.type) }
    }),
  )
  return { results }
}
