import { connection } from "next/server";
import { PageHeader } from "@/components/ui";
import { PhotoGallery } from "@/components/gallery/PhotoGallery";
import { getPhotoStore } from "@/lib/gallery";

export const metadata = { title: "Gallery — Marlan & Tramaine" };

export default async function GalleryPage() {
  await connection();
  const keys = await getPhotoStore().list();
  const photos = keys.map((key, i) => ({
    src: `/api/gallery/${encodeURIComponent(key)}`,
    alt: `Wedding photo ${i + 1} of ${keys.length}`,
  }));

  return (
    <div
      className="mx-auto"
      style={{ maxWidth: 1100, padding: "clamp(40px,6vw,64px) clamp(20px,5vw,40px)" }}
    >
      <PageHeader eyebrow="MEMORIES" title="Gallery" />

      {photos.length === 0 ? (
        <p
          className="font-serif text-ink-muted leading-[1.6] text-center mx-auto"
          style={{ fontSize: "18px", maxWidth: 620 }}
        >
          Photos are on their way &mdash; check back soon.
        </p>
      ) : (
        <PhotoGallery photos={photos} />
      )}
    </div>
  );
}
