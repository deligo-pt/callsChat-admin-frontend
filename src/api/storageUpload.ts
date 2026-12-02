/**
 * PUT a file **straight to storage** with a pre-signed URL.
 *
 * Shared by the catalog editors and App Releases (plan.md D4). Moved here from
 * `api/catalog.ts` unchanged except for two additions App Releases needs: the
 * byte counts on progress, and an `AbortSignal` for a Cancel button.
 *
 * ⚠️ **`apiClient` is deliberately not used, and must not be.** This request
 * does not go to our API: it goes to a pre-signed S3 URL that already carries
 * its own credentials in the query string. Sending our `Authorization` header
 * there would leak an admin bearer token to a storage host, and S3 rejects
 * requests whose signed headers do not match anyway.
 *
 * ⚠️ `XMLHttpRequest` rather than `fetch`, for the one reason that still
 * justifies it: upload progress. `fetch` has no request-progress event, and a
 * file large enough to need a direct-to-storage upload is large enough that a
 * silent bar is a broken one.
 */

/** No upload progress for this long means the storage host isn't answering. */
export const UPLOAD_STALL_MS = 30_000

export const UPLOAD_CANCELLED_MESSAGE = 'The upload was cancelled.'

export interface UploadOptions {
  /** Aborting it cancels the PUT; the promise rejects with {@link UPLOAD_CANCELLED_MESSAGE}. */
  readonly signal?: AbortSignal
}

export function uploadToStorage(
  uploadUrl: string,
  file: File,
  onProgress?: (percent: number, loadedBytes: number, totalBytes: number) => void,
  /**
   * ⚠️ Passed explicitly because `file.type` can be empty for a `.json` file
   * (G3) and for an `.apk` on most systems. The PUT must carry the same type
   * the presign named, or storage serves the file back as
   * `application/octet-stream`.
   */
  contentType: string = file.type,
  options: UploadOptions = {},
): Promise<void> {
  return new Promise((resolve, reject) => {
    const { signal } = options
    if (signal?.aborted) {
      reject(new Error(UPLOAD_CANCELLED_MESSAGE))
      return
    }

    const request = new XMLHttpRequest()
    request.open('PUT', uploadUrl, true)
    request.setRequestHeader('Content-Type', contentType)

    /*
     * ⚠️ A storage host that never answers leaves an XHR open for minutes
     * with the bar at 0% (measured 2026-11-02: media.callschat.com timed out
     * on every port). Give up when nothing has moved for a while, and say so.
     */
    let stalled = false
    let watchdog = setTimeout(stall, UPLOAD_STALL_MS)
    function stall() {
      stalled = true
      request.abort()
    }
    function cancel() {
      request.abort()
    }
    signal?.addEventListener('abort', cancel, { once: true })
    function settle() {
      clearTimeout(watchdog)
      signal?.removeEventListener('abort', cancel)
    }

    request.upload.onprogress = (event) => {
      clearTimeout(watchdog)
      watchdog = setTimeout(stall, UPLOAD_STALL_MS)
      if (!onProgress || !event.lengthComputable) return
      onProgress(
        Math.round((event.loaded / event.total) * 100),
        event.loaded,
        event.total,
      )
    }

    request.onload = () => {
      settle()
      if (request.status >= 200 && request.status < 300) {
        /*
         * ⚠️ Not every upload reports progress: a small file can finish before
         * the first event, and none arrive through the mock service worker
         * (measured, AR0). Always end on 100% so a bar never stops short.
         */
        onProgress?.(100, file.size, file.size)
        resolve()
        return
      }
      /*
       * ⚠️ The storage host answers XML, not our JSON envelope, so there is
       * no `error.message` to surface. The status is all there is.
       */
      reject(new Error(`The file could not be uploaded (status ${request.status}).`))
    }

    request.onerror = () => {
      settle()
      reject(
        new Error('The file could not be uploaded. The storage host did not respond.'),
      )
    }
    request.onabort = () => {
      settle()
      reject(
        new Error(
          stalled
            ? `The storage server did not respond for ${UPLOAD_STALL_MS / 1000} seconds, so the upload was stopped.`
            : UPLOAD_CANCELLED_MESSAGE,
        ),
      )
    }

    request.send(file)
  })
}
