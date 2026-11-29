'use client'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { requestUploads } from '@/app/(site)/gallery/upload/actions'
import { checkUpload } from '@/lib/galleryRules'
import { postForm } from '@/lib/uploadClient'

const MAX_CONCURRENT = 3

type Status = 'queued' | 'uploading' | 'done' | 'failed' | 'rejected'

interface Item {
  id: number
  file: File
  previewUrl: string | null
  status: Status
  progress: number
  error?: string
}

export function PhotoUploader() {
  const [items, setItems] = useState<Item[]>([])
  const [dragging, setDragging] = useState(false)
  const nextId = useRef(0)
  const queue = useRef<Item[]>([])
  const inFlight = useRef(0)
  const previews = useRef<string[]>([])

  useEffect(() => {
    const urls = previews.current
    return () => urls.forEach((u) => URL.revokeObjectURL(u))
  }, [])

  function update(id: number, patch: Partial<Item>) {
    setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...patch } : x)))
  }

  async function upload(item: Item) {
    update(item.id, { status: 'uploading', progress: 0, error: undefined })
    try {
      const { name, type, size } = item.file
      const res = await requestUploads([{ name, type, size }])
      if ('error' in res) throw new Error(res.error)
      const result = res.results[0]
      if ('error' in result) throw new Error(result.error)
      await postForm(result.form, item.file, (progress) => update(item.id, { progress }))
      update(item.id, { status: 'done', progress: 1 })
    } catch (err) {
      update(item.id, {
        status: 'failed',
        error: err instanceof Error ? err.message : 'Upload failed',
      })
    }
  }

  function pump() {
    while (inFlight.current < MAX_CONCURRENT && queue.current.length > 0) {
      const item = queue.current.shift()!
      inFlight.current++
      upload(item).finally(() => {
        inFlight.current--
        pump()
      })
    }
  }

  function addFiles(files: Iterable<File>) {
    const added = Array.from(files).map((file): Item => {
      const error = checkUpload(file) ?? undefined
      const previewUrl = error ? null : URL.createObjectURL(file)
      if (previewUrl) previews.current.push(previewUrl)
      return {
        id: nextId.current++,
        file,
        previewUrl,
        status: error ? 'rejected' : 'queued',
        progress: 0,
        error,
      }
    })
    setItems((xs) => [...xs, ...added])
    queue.current.push(...added.filter((i) => i.status === 'queued'))
    pump()
  }

  function retry(item: Item) {
    update(item.id, { status: 'queued', progress: 0, error: undefined })
    queue.current.push(item)
    pump()
  }

  const doneCount = items.filter((i) => i.status === 'done').length
  const busy = items.some((i) => i.status === 'queued' || i.status === 'uploading')

  return (
    <div>
      <label
        data-testid="drop-zone"
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          addFiles(e.dataTransfer.files)
        }}
        className="flex cursor-pointer flex-col items-center justify-center text-center transition-colors"
        style={{
          border: `2px dashed ${dragging ? 'var(--color-gold-deep)' : 'rgba(176,138,54,.55)'}`,
          background: dragging ? 'var(--color-paper-card-warm)' : 'var(--color-paper-card)',
          padding: 'clamp(32px,6vw,56px) 20px',
          borderRadius: 4,
        }}
      >
        <span className="font-serif italic text-ink" style={{ fontSize: 'clamp(22px,3.4vw,26px)' }}>
          Drop your photos here
        </span>
        <span className="mt-2 font-serif text-[17px] text-ink-muted">
          or tap to choose from your device
        </span>
        <span className="mt-3 font-serif text-[14px] text-ink-muted">
          JPEG, PNG, WebP, AVIF or GIF · up to 25 MB each
        </span>
        <input
          type="file"
          multiple
          accept="image/*"
          aria-label="Choose photos"
          className="sr-only"
          onChange={(e) => {
            if (e.target.files) addFiles(e.target.files)
            e.target.value = ''
          }}
        />
      </label>

      {items.length > 0 && (
        <ul className="mt-6 flex flex-col gap-3">
          {items.map((item) => (
            <UploadRow key={item.id} item={item} onRetry={() => retry(item)} />
          ))}
        </ul>
      )}

      {doneCount > 0 && !busy && (
        <p className="mt-6 text-center font-serif text-[18px] text-ink-soft">
          Thank you! {doneCount === 1 ? 'Your photo is' : `${doneCount} photos are`} now in the{' '}
          <Link href="/gallery" className="text-ink underline underline-offset-2 hover:text-gold-deep">
            gallery
          </Link>
          .
        </p>
      )}
    </div>
  )
}

function UploadRow({ item, onRetry }: { item: Item; onRetry: () => void }) {
  const failed = item.status === 'failed' || item.status === 'rejected'
  return (
    <li
      className="flex items-center gap-3"
      style={{ border: '1px solid rgba(176,138,54,.35)', padding: 8, background: 'var(--color-paper-card)' }}
    >
      {item.previewUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- local blob preview
        <img src={item.previewUrl} alt="" className="h-12 w-12 shrink-0 object-cover" />
      ) : (
        <span className="h-12 w-12 shrink-0" style={{ background: 'var(--color-paper-panel)' }} />
      )}
      <div className="min-w-0 flex-1">
        <div className="truncate font-serif text-[16px] text-ink">{item.file.name}</div>
        {item.status === 'uploading' || item.status === 'queued' ? (
          <div
            className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full"
            style={{ background: 'var(--color-paper-panel)' }}
            role="progressbar"
            aria-valuenow={Math.round(item.progress * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="h-full transition-[width]"
              style={{ width: `${item.progress * 100}%`, background: 'var(--color-gold-deep)' }}
            />
          </div>
        ) : (
          <div
            className="font-serif text-[14px]"
            style={{ color: failed ? 'var(--color-acc-rust)' : 'var(--color-acc-green-deep)' }}
          >
            {item.status === 'done' ? 'Uploaded' : item.error}
          </div>
        )}
      </div>
      {item.status === 'failed' && (
        <button
          type="button"
          onClick={onRetry}
          className="font-label shrink-0 text-[11px] tracking-[.12em] text-paper-raised bg-gold-deep rounded-[2px] px-3 py-2 hover:bg-[#6a4e10]"
        >
          RETRY
        </button>
      )}
    </li>
  )
}
