import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { PhotoUploader } from "@/components/gallery/PhotoUploader";

export const metadata = { title: "Share your photos — Marlan & Tramaine" };

export default function GalleryUploadPage() {
  return (
    <div
      className="mx-auto"
      style={{ maxWidth: 680, padding: "clamp(40px,6vw,64px) clamp(20px,5vw,40px)" }}
    >
      <PageHeader eyebrow="GALLERY" title="Share your photos" />

      <p
        className="font-serif text-ink-soft leading-[1.65] text-center mx-auto mb-10"
        style={{ fontSize: "clamp(18px,2.4vw,20px)", maxWidth: 560 }}
      >
        We&rsquo;d love to see the celebrations through your eyes. Add as many
        photos as you like &mdash; they&rsquo;ll appear in the gallery for
        everyone to enjoy.
      </p>

      <PhotoUploader />

      <p className="mt-10 text-center">
        <Link
          href="/gallery"
          className="font-serif text-[17px] text-ink underline underline-offset-2 hover:text-gold-deep"
        >
          Back to the gallery
        </Link>
      </p>
    </div>
  );
}
