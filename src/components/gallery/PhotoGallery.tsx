'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import Image from 'next/image'

export interface GalleryPhoto {
  src: string
  alt: string
}

const SWIPE_THRESHOLD_PX = 50

export function PhotoGallery({ photos }: { photos: GalleryPhoto[] }) {
  const [openIndex, setOpenIndex] = useState<number | null>(null)
  const touchStartX = useRef<number | null>(null)
  const count = photos.length
  const isOpen = openIndex !== null

  const close = useCallback(() => setOpenIndex(null), [])
  const step = useCallback(
    (delta: number) =>
      setOpenIndex((i) => (i === null ? i : (i + delta + count) % count)),
    [count],
  )

  useEffect(() => {
    if (!isOpen) return
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') close()
      else if (e.key === 'ArrowLeft') step(-1)
      else if (e.key === 'ArrowRight') step(1)
    }
    document.addEventListener('keydown', onKey)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
    }
  }, [isOpen, close, step])

  const current = openIndex === null ? null : photos[openIndex]

  return (
    <>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {photos.map((photo, i) => (
          <li key={photo.src}>
            <button
              type="button"
              onClick={() => setOpenIndex(i)}
              className="relative block aspect-square w-full cursor-zoom-in transition-opacity hover:opacity-90"
              style={{ border: '1px solid rgba(176,138,54,.5)', padding: 5 }}
              aria-label={`Open ${photo.alt}`}
            >
              <span className="relative block h-full w-full">
                <Image
                  src={photo.src}
                  alt={photo.alt}
                  fill
                  sizes="(min-width: 1024px) 260px, (min-width: 640px) 33vw, 50vw"
                  className="object-cover"
                  loading={i < 4 ? 'eager' : 'lazy'}
                />
              </span>
            </button>
          </li>
        ))}
      </ul>

      {current && openIndex !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={current.alt}
          onClick={close}
          onTouchStart={(e) => {
            touchStartX.current = e.touches[0].clientX
          }}
          onTouchEnd={(e) => {
            if (touchStartX.current === null) return
            const dx = e.changedTouches[0].clientX - touchStartX.current
            touchStartX.current = null
            if (Math.abs(dx) > SWIPE_THRESHOLD_PX) step(dx < 0 ? 1 : -1)
          }}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center"
          style={{ background: 'rgba(20,12,4,.9)', padding: 'clamp(16px,4vw,48px)' }}
        >
          <button
            type="button"
            onClick={close}
            aria-label="Close"
            className="absolute right-4 top-4 z-10 font-serif leading-none transition-opacity hover:opacity-70"
            style={{ color: 'var(--color-footer-name)', fontSize: 38 }}
          >
            &times;
          </button>

          {count > 1 && (
            <>
              <ArrowButton direction="previous" onClick={() => step(-1)} />
              <ArrowButton direction="next" onClick={() => step(1)} />
            </>
          )}

          <figure
            className="flex flex-col items-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="relative"
              style={{ width: 'min(84vw, 1100px)', height: '80vh' }}
            >
              <Image
                key={current.src}
                src={current.src}
                alt={current.alt}
                fill
                sizes="84vw"
                className="object-contain"
                priority
              />
            </div>
            <figcaption
              className="mt-3 font-serif"
              style={{ color: 'var(--color-footer-body)', fontSize: 16 }}
            >
              {openIndex + 1} / {count}
            </figcaption>
          </figure>
        </div>
      )}
    </>
  )
}

function ArrowButton({
  direction,
  onClick,
}: {
  direction: 'previous' | 'next'
  onClick: () => void
}) {
  const isPrev = direction === 'previous'
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
      aria-label={isPrev ? 'Previous photo' : 'Next photo'}
      className={`absolute top-1/2 z-10 -translate-y-1/2 font-serif leading-none transition-opacity hover:opacity-70 ${
        isPrev ? 'left-2 sm:left-4' : 'right-2 sm:right-4'
      }`}
      style={{ color: 'var(--color-footer-name)', fontSize: 48, padding: 8 }}
    >
      {isPrev ? '‹' : '›'}
    </button>
  )
}
