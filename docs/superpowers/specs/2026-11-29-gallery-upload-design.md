# Gallery photo upload — design

## Names

| Name | Meaning |
|---|---|
| Upload page | `/gallery/upload`, a public page where guests add photos |
| Signed upload form | A one-off permission the site creates for one file: S3 accepts that file, under that name, until it expires |
| Photo store | `src/lib/gallery.ts`: reads photos from S3, or from the local `.gallery/` folder when no bucket is set |
| Local stand-in | In dev without a bucket, the site's own `/api/gallery/upload` route plays the part of S3 |

## Why

Guests should be able to share their own wedding photos to `/gallery` without logging in, from a phone or a computer.

## Goals

- Drag and drop one or many files, or open the device's file picker and choose one or many.
- Per-file progress, with a clear error and a retry for files that fail.
- Uploaded photos appear on `/gallery` straight away (on the next page load).
- Uploads only go through the site. The bucket can't be written to by any other route.
- Works locally without AWS, using the `.gallery/` folder.

## Non-goals

- Logins, approval before photos appear, or an admin delete screen. Photos get removed with the AWS CLI. Prod versioning lets you recover a deleted or overwritten photo.
- Rate limiting by visitor. There's nothing in place for it. Each request caps the number and size of files instead.
- Converting HEIC or other formats that browsers can't display.

## Approaches

| | Signed one-off uploads (**picked**) | Everything through the site |
|---|---|---|
| Path | Browser asks the site, the site signs one form per file, the browser sends the file straight to S3 | Browser shrinks each photo to under about 4 MB and sends it to the site, which saves it to S3 |
| Quality | Full originals | Shrunk to about 2,500 px. Originals lost. |
| Why picked | Keeps the originals and works for big phone photos. S3 still rejects anything the site didn't sign. | — |

## How it works

```
browser ──requestUploads([{name,type,size}…])──▶ server action
        ◀── [{url, fields}] one signed form per file (5 min) ──
browser ──multipart POST, file + fields──▶ S3   (or /api/gallery/upload locally)
```

- **Server action `requestUploads`** checks each file:
  - The type must be JPEG, PNG, WebP, AVIF or GIF (the types the gallery displays).
  - The size must be 25 MB or less.
  - There can be at most 20 files per call.

  The action then picks the file name itself, as `<upload-time>-<random>.<ext>` at the top level of the bucket. Guests can't choose names or overwrite each other's photos. Because the name starts with the upload time, the gallery's name order is also upload order.
- **Each signed form (S3 presigned POST)** fixes:
  - the exact name
  - the exact content type
  - a size range of 1 byte to 25 MB
  - an expiry of 5 minutes
- **Bucket permissions:**
  - The site's IAM user gains `s3:PutObject` on the bucket's objects. It still can't delete or change settings.
  - Public access stays fully blocked.
  - The CORS setting allows browser POSTs only from the site's own address: prod `https://wedding.liedeman.perumal.co.za`; dev `http://localhost:3000` and `https://*.vercel.app` for Preview deploys. The signature is still required either way.
- **Local stand-in:** with no bucket set, the signed form points at `/api/gallery/upload`. The fields carry an HMAC token (signed with `COOKIE_SECRET`) covering the same rules. The route checks the token and the rules, then writes into `.gallery/`. The route returns 404 when a bucket is configured.
- **Upload page (client):**
  - It has a drop zone, plus a hidden `<input type="file" multiple accept="image/*">` that the zone opens when clicked or tapped.
  - Files the gallery can't show are flagged straight away and never sent.
  - Each file uploads with `XMLHttpRequest`, because `fetch` can't report upload progress. Each one shows a progress bar, then done or failed with retry. Three upload at a time.
  - A "View gallery" link appears when they finish.
- **Gallery page** gains a "Share your photos" link to the upload page. The nav stays as it is.

## Calls I made (check these)

- 25 MB per file, 20 files per request, 3 uploads at a time.
- The upload page is at `/gallery/upload`. It's linked from the gallery page, not the nav.
- Vercel Preview origins (`*.vercel.app`) are allowed in the dev bucket's CORS only.

## Left to the builder

- Wording and styling, following the Attire and Gallery pages.
- Unverified: whether iOS Safari converts HEIC to JPEG for `accept="image/*"`. Check on a real iPhone. If it doesn't, those files get the "can't be shown" message.
