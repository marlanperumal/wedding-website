import { getPhotoStore } from '@/lib/gallery'

export async function GET(_req: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params
  const photo = await getPhotoStore().get(key)
  if (!photo) return new Response('Not found', { status: 404 })

  return new Response(photo.body as BodyInit, {
    headers: {
      'Content-Type': photo.contentType,
      'Cache-Control': 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
