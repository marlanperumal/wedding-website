import Link from "next/link";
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

      <div className="flex justify-center mb-10">
        <Link
          href="/gallery/upload"
          className="font-label text-[11px] tracking-[.16em] text-paper-raised bg-gold-deep rounded-[2px] transition-colors hover:bg-[#6a4e10] px-5 py-[10px]"
        >
          SHARE YOUR PHOTOS
        </Link>
      </div>

      {photos.length === 0 ? (
        <p
          className="font-serif text-ink-muted leading-[1.6] text-center mx-auto"
          style={{ fontSize: "18px", maxWidth: 620 }}
        >
          Photos are on their way &mdash; check back soon, or be the first to share yours.
        </p>
      ) : (
        <PhotoGallery photos={photos} />
      )}
    </div>
  );
}
