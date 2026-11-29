// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const requestUploads = vi.fn()
const postForm = vi.fn()
vi.mock('@/app/(site)/gallery/upload/actions', () => ({
  requestUploads: (...a: unknown[]) => requestUploads(...a),
}))
vi.mock('@/lib/uploadClient', () => ({ postForm: (...a: unknown[]) => postForm(...a) }))

import { PhotoUploader } from '@/components/gallery/PhotoUploader'

const form = { url: '/u', fields: {} }
const jpeg = (name: string, size = 1000) => {
  const f = new File(['x'], name, { type: 'image/jpeg' })
  Object.defineProperty(f, 'size', { value: size })
  return f
}
const choose = (files: File[]) =>
  fireEvent.change(screen.getByLabelText(/choose photos/i), { target: { files } })

beforeEach(() => {
  requestUploads.mockReset().mockResolvedValue({ results: [{ form }] })
  postForm.mockReset()
  URL.createObjectURL = vi.fn(() => 'blob:x')
  URL.revokeObjectURL = vi.fn()
})
afterEach(cleanup)

describe('PhotoUploader', () => {
  it('uploads chosen files, at most 3 at a time', async () => {
    const pending: (() => void)[] = []
    postForm.mockImplementation(() => new Promise<void>((r) => pending.push(r)))
    render(<PhotoUploader />)
    choose([1, 2, 3, 4, 5].map((n) => jpeg(`p${n}.jpg`)))

    expect(screen.getAllByRole('listitem')).toHaveLength(5)
    await waitFor(() => expect(postForm).toHaveBeenCalledTimes(3))

    await act(async () => pending.shift()!())
    await waitFor(() => expect(postForm).toHaveBeenCalledTimes(4))
    await act(async () => pending.splice(0).forEach((r) => r()))
    await waitFor(() => expect(postForm).toHaveBeenCalledTimes(5))
    await act(async () => pending.splice(0).forEach((r) => r()))
    await waitFor(() => expect(screen.getAllByText('Uploaded')).toHaveLength(5))
  })

  it('accepts files dropped onto the drop zone', async () => {
    postForm.mockResolvedValue(undefined)
    render(<PhotoUploader />)
    fireEvent.drop(screen.getByTestId('drop-zone'), { dataTransfer: { files: [jpeg('d.jpg')] } })
    await waitFor(() => expect(screen.getByText('Uploaded')).toBeTruthy())
  })

  it('rejects unsupported or oversized files without contacting the server', async () => {
    render(<PhotoUploader />)
    choose([new File(['x'], 'notes.txt', { type: 'text/plain' }), jpeg('big.jpg', 30 * 1024 * 1024)])
    expect(screen.getByText(/only jpeg, png/i)).toBeTruthy()
    expect(screen.getByText(/over 25 mb/i)).toBeTruthy()
    expect(requestUploads).not.toHaveBeenCalled()
  })

  it('offers a retry that asks for a fresh upload form', async () => {
    postForm.mockRejectedValueOnce(new Error('Upload failed (500)')).mockResolvedValueOnce(undefined)
    render(<PhotoUploader />)
    choose([jpeg('a.jpg')])
    fireEvent.click(await screen.findByRole('button', { name: /retry/i }))
    await waitFor(() => expect(screen.getByText('Uploaded')).toBeTruthy())
    expect(requestUploads).toHaveBeenCalledTimes(2)
  })

  it('shows a server refusal as a failure', async () => {
    requestUploads.mockResolvedValue({ results: [{ error: 'This photo is over 25 MB.' }] })
    render(<PhotoUploader />)
    choose([jpeg('a.jpg')])
    expect(await screen.findByText('This photo is over 25 MB.')).toBeTruthy()
    expect(postForm).not.toHaveBeenCalled()
  })
})
