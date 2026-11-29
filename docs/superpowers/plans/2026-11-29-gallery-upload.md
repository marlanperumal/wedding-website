# Gallery Photo Upload Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let guests, with no login, upload one or many photos to the gallery bucket from `/gallery/upload`, by drag and drop or the device's file picker.

**Architecture:** A server action checks the file details and returns one signed upload form per file: an S3 presigned POST, or, with no bucket set, an HMAC-signed form aimed at a local stand-in route that writes to `.gallery/`. The browser posts each file straight to that form's URL with `XMLHttpRequest`, showing progress, three at a time.

**Tech Stack:** Next.js 16 server actions and route handlers, `@aws-sdk/s3-presigned-post`, Vitest and Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-29-gallery-upload-design.md`

## Global Constraints

- Allowed types: `image/jpeg`, `image/png`, `image/webp`, `image/avif`, `image/gif`.
- Max 25 MB per file (`25 * 1024 * 1024`), min 1 byte. Max 20 files per `requestUploads` call. Signed forms expire after 300 s.
- Key format: `<UTC yyyymmddThhmmssZ>-<8 hex>.<ext>` at the bucket top level (under `GALLERY_S3_PREFIX` if set). The extension comes from the type: jpeg→`jpg`, otherwise the subtype.
- IAM gets `s3:PutObject` only (no delete). CORS: prod `https://wedding.liedeman.perumal.co.za`; dev `http://localhost:3000` and `https://*.vercel.app`; method POST.

## Review Focus

- The same key is posted twice locally (replay inside 5 min) → the second post fails rather than overwriting. Test this in Task 2.
- A file's `Content-Type` field is swapped after signing → rejected. Test this in Task 2.
- A guest uploads more than 3 files → never more than 3 in flight; the rest queue. Test this in Task 3.
- A non-image or a file over 25 MB is dropped → shown as rejected, with no network call. Test this in Task 3.
- An upload fails → retry asks for a fresh form, because the old one may have expired. Test this in Task 3.

---

### Task 1: Upload forms in the photo store + `requestUploads` action

**Files:** Modify `src/lib/gallery.ts`; create `src/lib/localUpload.ts` and `src/app/(site)/gallery/upload/actions.ts`; test `src/__tests__/lib/gallery.test.ts` and `src/__tests__/lib/local-upload.test.ts`.

**Interfaces (produces):**
- `UPLOAD_TYPES: Record<string,string>` (type → extension), `MAX_UPLOAD_BYTES`, `MAX_FILES_PER_REQUEST`, `UPLOAD_TTL_SECONDS`
- `newPhotoKey(contentType: string, now?: Date, rand?: () => string): string`
- `interface UploadForm { url: string; fields: Record<string,string> }`
- `PhotoStore.createUpload(key: string, contentType: string): Promise<UploadForm>`
- `checkUpload(file: {name:string; type:string; size:number}): string | null` (returns an error message or null)
- `signLocalUpload(p: {key; contentType; expires:number}, secret): Promise<string>`, `verifyLocalUpload(token, secret, nowMs?): Promise<payload|null>`
- Action `requestUploads(files: FileMeta[]): Promise<{ results: ({form: UploadForm} | {error: string})[] } | { error: string }>`

- [ ] Tests: `newPhotoKey('image/jpeg', new Date('2026-11-29T10:22:33Z'), () => 'ab12cd34') === '20261129T102233Z-ab12cd34.jpg'`, and the result passes `isValidPhotoKey`. `checkUpload` rejects `text/plain`, size 0, and size `MAX+1`, and accepts a 1 MB JPEG. S3 `createUpload` (real `S3Client` with fake static credentials) returns a URL naming the bucket, `fields.key === prefix+key`, `fields['Content-Type']`, and a decoded `Policy` that contains `["content-length-range",1,26214400]`. Local `createUpload` returns url `/api/gallery/upload` with a token that `verifyLocalUpload` accepts. A tampered or expired token → null.
- [ ] Run → fail; implement; run → pass. The action rejects more than 20 files as a whole, and checks each file with `checkUpload`.
- [ ] Commit.

### Task 2: Local stand-in route `POST /api/gallery/upload`

**Files:** Create `src/app/api/gallery/upload/route.ts`; test `src/__tests__/app/gallery-upload-route.test.ts`.

**Consumes:** `verifyLocalUpload`, `MAX_UPLOAD_BYTES`, `GALLERY_LOCAL_DIR`.

- [ ] Tests (temp dir through `GALLERY_LOCAL_DIR`): a valid form → 204 and the file is written. Bad token → 403. Changed `Content-Type` field → 403. Empty file → 400. The same key twice → second post 409, first file unchanged. `GALLERY_S3_BUCKET` set → 404.
- [ ] Implement: write with flag `wx`. Run → pass. Commit.

### Task 3: Upload page and `PhotoUploader` client

**Files:** Create `src/app/(site)/gallery/upload/page.tsx`, `src/components/gallery/PhotoUploader.tsx` and `src/lib/uploadClient.ts` (`postForm(form: UploadForm, file: File, onProgress: (fraction:number)=>void): Promise<void>`); modify `src/app/(site)/gallery/page.tsx` (add a "Share your photos" link); test `src/__tests__/components/photo-uploader.test.tsx`.

- [ ] Tests (mock the action and `postForm`): choosing 5 files through the input shows 5 rows. `postForm` is in flight for at most 3. A `.txt` and a 30 MB file show the rejected message with no action call. A file whose `postForm` rejects shows a retry, and retry calls `requestUploads` again, then shows done.
- [ ] Implement. The drop zone is a `<label>` wrapping a hidden `<input type=file multiple accept="image/*">` with drag handlers. A form is requested just before each file's upload, so a long queue never hits an expired form. Run → pass. Commit.

### Task 4: AWS permissions, docs, verify

- [ ] Add `s3:PutObject` on `arn:aws:s3:::<bucket>/*` to the `gallery-read` policy (rename it to `gallery-site`). Put the CORS setting on each bucket as above.
- [ ] Check against the dev bucket: a signed POST from the dev key succeeds, and a plain unsigned POST is refused.
- [ ] Update CLAUDE.md. Run the full tests, typecheck and build. Check the page in the browser. Commit and push.
