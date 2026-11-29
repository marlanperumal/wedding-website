// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

vi.mock('next/image', () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}))

import { PhotoGallery } from '@/components/gallery/PhotoGallery'

const photos = [
  { src: '/api/gallery/a.jpg', alt: 'Photo 1' },
  { src: '/api/gallery/b.jpg', alt: 'Photo 2' },
  { src: '/api/gallery/c.jpg', alt: 'Photo 3' },
]

const dialogImageSrc = () =>
  screen.getByRole('dialog').querySelector('img')!.getAttribute('src')

afterEach(cleanup)

describe('PhotoGallery', () => {
  it('opens the clicked photo in the overlay', () => {
    render(<PhotoGallery photos={photos} />)
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByLabelText('Open Photo 2'))
    expect(dialogImageSrc()).toBe('/api/gallery/b.jpg')
    expect(screen.getByText('2 / 3')).toBeTruthy()
  })

  it('moves with arrow keys and wraps around at both ends', () => {
    render(<PhotoGallery photos={photos} />)
    fireEvent.click(screen.getByLabelText('Open Photo 3'))
    fireEvent.keyDown(document, { key: 'ArrowRight' })
    expect(dialogImageSrc()).toBe('/api/gallery/a.jpg')
    fireEvent.keyDown(document, { key: 'ArrowLeft' })
    expect(dialogImageSrc()).toBe('/api/gallery/c.jpg')
  })

  it('moves with the on-screen buttons without closing', () => {
    render(<PhotoGallery photos={photos} />)
    fireEvent.click(screen.getByLabelText('Open Photo 1'))
    fireEvent.click(screen.getByLabelText('Next photo'))
    expect(dialogImageSrc()).toBe('/api/gallery/b.jpg')
    fireEvent.click(screen.getByLabelText('Previous photo'))
    expect(dialogImageSrc()).toBe('/api/gallery/a.jpg')
  })

  it('closes on Escape and restores page scrolling', () => {
    render(<PhotoGallery photos={photos} />)
    fireEvent.click(screen.getByLabelText('Open Photo 1'))
    expect(document.body.style.overflow).toBe('hidden')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.body.style.overflow).toBe('')
  })

  it('hides the arrows when there is only one photo', () => {
    render(<PhotoGallery photos={photos.slice(0, 1)} />)
    fireEvent.click(screen.getByLabelText('Open Photo 1'))
    expect(screen.queryByLabelText('Next photo')).toBeNull()
  })
})
