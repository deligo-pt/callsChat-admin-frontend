import { AlertTriangle, FileUp, Loader2, PackageCheck, X } from 'lucide-react'
import { useId, useRef, useState, type DragEvent } from 'react'
import { toast } from 'sonner'

import { uploadApk } from '@/api/appReleases'
import { UPLOAD_CANCELLED_MESSAGE } from '@/api/storageUpload'
import { isAppError } from '@/api/errors'
import { FormField } from '@/components/form'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/cn'
import { formatBytes } from '@/lib/format'
import { useUnsavedChangesGuard } from '@/lib/hooks/useUnsavedChangesGuard'
import {
  APK_CONTENT_TYPE,
  APP_NAMES,
  APP_TYPES,
  RELEASE_ERROR_CODES,
  type AppReleaseStats,
  type AppType,
} from '@/types/appReleases'

import { parseApk, type ParsedApk } from './apkParser'
import {
  checkFile,
  mapUploadError,
  parseVersionCode,
  sha256Hex,
  uploadWarnings,
  validateUpload,
  type UploadErrors,
  type UploadValues,
} from './uploadForm'
import { useCommitAppRelease, usePresignAppRelease } from './useAppReleases'

/**
 * "Upload new APK" (plan.md AR2, guide §4.3–4.4 and §7.4).
 *
 * The 3-step flow, in the order that wastes least (D7):
 * 1. check the form and the file here;
 * 2. presign — a duplicate version fails in seconds, before any bytes move;
 * 3. PUT straight to storage with a bar and Cancel;
 * 4. commit. If that fails after the upload, the storage key is kept and
 *    "Retry saving" commits again without re-uploading.
 *
 * Once a file is in storage, the app, file, version name and code are locked:
 * the storage key was issued for exactly those. "Start over" unlocks them.
 *
 * The page remounts this (a new `key`) on every open, so each upload starts
 * from a clean form on the page's current app.
 */

type Phase = 'idle' | 'checking' | 'presigning' | 'uploading' | 'saving'

interface Uploaded {
  readonly storageKey: string
  readonly sha256: string | null
}

const EMPTY: Omit<UploadValues, 'app'> = {
  file: null,
  appName: '',
  versionName: '',
  versionCode: '',
  minOsVersion: '',
  releaseNotes: '',
}

export interface UploadReleaseDrawerProps {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  /** Pre-selected app: the page's app tab, or Personal on "All apps". */
  readonly defaultApp: AppType
  /** For the "lower than live" warning. */
  readonly stats: AppReleaseStats | undefined
}

export function UploadReleaseDrawer({
  open,
  onOpenChange,
  defaultApp,
  stats,
}: UploadReleaseDrawerProps) {
  const [values, setValues] = useState<UploadValues>({ app: defaultApp, ...EMPTY })
  const [setAsLive, setSetAsLive] = useState(true)
  const [errors, setErrors] = useState<UploadErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [parsing, setParsing] = useState(false)
  const [parsed, setParsed] = useState<ParsedApk | null>(null)
  const [parseNote, setParseNote] = useState<string | null>(null)
  const [phase, setPhase] = useState<Phase>('idle')
  const [progress, setProgress] = useState<{ percent: number; loaded: number } | null>(
    null,
  )
  const [uploaded, setUploaded] = useState<Uploaded | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const parseRun = useRef(0)

  const presign = usePresignAppRelease()
  const commit = useCommitAppRelease()

  const busy = phase !== 'idle'
  const locked = busy || uploaded !== null
  const dirty =
    values.file !== null ||
    values.appName !== '' ||
    values.versionName !== '' ||
    values.versionCode !== '' ||
    values.minOsVersion !== '' ||
    values.releaseNotes !== ''

  useUnsavedChangesGuard(
    open && (dirty || busy),
    busy
      ? 'An APK is still uploading. Leave and cancel the upload?'
      : 'This APK has not been saved. Leave without saving?',
  )

  const live =
    (values.app === 'PERSONAL' ? stats?.personal.latest : stats?.business.latest) ??
    null
  const warnings = uploadWarnings(
    values,
    parsed?.packageName ?? null,
    live && typeof live.versionCode === 'number' && live.versionName
      ? { versionName: live.versionName, versionCode: live.versionCode }
      : null,
  )

  function set<K extends keyof UploadValues>(key: K, value: UploadValues[K]) {
    setValues((current) => ({ ...current, [key]: value }))
    setErrors((current) => {
      if (!(key in current)) return current
      const next = { ...current }
      delete next[key as keyof UploadErrors]
      return next
    })
    setFormError(null)
  }

  async function chooseFile(file: File | null) {
    if (locked || !file) return
    const problem = checkFile(file)
    set('file', file)
    setParsed(null)
    setParseNote(null)
    if (problem) {
      setErrors((current) => ({ ...current, file: problem }))
      return
    }
    const run = ++parseRun.current
    setParsing(true)
    try {
      const info = await parseApk(file)
      if (run !== parseRun.current) return
      setParsed(info)
      /* Fill only what the manifest actually says; never blank a typed value. */
      setValues((current) => ({
        ...current,
        appName: info.appName ?? current.appName,
        versionName: info.versionName ?? current.versionName,
        versionCode:
          info.versionCode !== null ? String(info.versionCode) : current.versionCode,
        minOsVersion: info.minOsVersion ?? current.minOsVersion,
      }))
      setErrors((current) => {
        const next = { ...current }
        if (info.versionName) delete next.versionName
        if (info.versionCode !== null) delete next.versionCode
        return next
      })
      if (!info.versionName || info.versionCode === null) {
        setParseNote(
          'Some details could not be read from this APK. Fill them in below.',
        )
      }
    } catch {
      if (run !== parseRun.current) return
      setParseNote(
        'The details could not be read from this APK automatically. Fill them in below; the upload still works.',
      )
    } finally {
      if (run === parseRun.current) setParsing(false)
    }
  }

  function clearFile() {
    if (locked) return
    parseRun.current += 1
    setParsing(false)
    setParsed(null)
    setParseNote(null)
    set('file', null)
  }

  async function save(target: Uploaded) {
    setPhase('saving')
    const code = parseVersionCode(values.versionCode)
    try {
      const release = await commit.mutateAsync({
        appType: values.app,
        platform: 'ANDROID',
        appName: values.appName.trim() || null,
        packageName: parsed?.packageName ?? null,
        versionName: values.versionName.trim(),
        versionCode: code ?? 0,
        fileName: values.file?.name ?? '',
        storageKey: target.storageKey,
        sha256Checksum: target.sha256,
        releaseNotes: values.releaseNotes.trim() || null,
        minOsVersion: values.minOsVersion.trim() || null,
        status: 'ACTIVE',
        setAsLatest: setAsLive,
        isMandatory: false,
      })
      const label = `${release.appName?.trim() || APP_NAMES[release.appType]} v${release.versionName} (Code ${release.versionCode})`
      toast.success(
        release.isLatest
          ? `${label} is uploaded and is now the live download.`
          : `${label} is uploaded. The live download has not changed.`,
      )
      setPhase('idle')
      setUploaded(null)
      onOpenChange(false)
    } catch (error) {
      setPhase('idle')
      const code = isAppError(error) ? error.serverCode : undefined
      if (code === RELEASE_ERROR_CODES.apkNotUploaded) {
        /* Storage has no file at that key: the only way on is a fresh upload. */
        setUploaded(null)
        setFormError(
          "The upload didn't finish, so the release wasn't saved. Upload it again.",
        )
        return
      }
      if (code === RELEASE_ERROR_CODES.duplicateRelease) {
        toast.info('This release was already saved.')
        setUploaded(null)
        onOpenChange(false)
        return
      }
      const mapped = mapUploadError(error, 'The release could not be saved.')
      if (mapped.field)
        setErrors((current) => ({ ...current, [mapped.field!]: mapped.message }))
      setFormError(
        `The APK is uploaded, but the release was not saved: ${mapped.message} Fix it and choose "Retry saving" — the file will not be uploaded again.`,
      )
    }
  }

  async function submit() {
    if (busy) return
    if (uploaded) {
      await save(uploaded)
      return
    }
    const found = validateUpload(values)
    setErrors(found)
    setFormError(null)
    if (Object.keys(found).length > 0) return
    const file = values.file!
    const code = parseVersionCode(values.versionCode)!

    setPhase('checking')
    const checksum = await sha256Hex(file)

    setPhase('presigning')
    let target: { uploadUrl: string; storageKey: string; contentType: string }
    try {
      target = await presign.mutateAsync({
        appType: values.app,
        platform: 'ANDROID',
        versionName: values.versionName.trim(),
        versionCode: code,
        fileName: file.name,
        fileSizeBytes: file.size,
      })
    } catch (error) {
      setPhase('idle')
      const mapped = mapUploadError(error, 'The upload could not be started.')
      if (mapped.field) setErrors({ [mapped.field]: mapped.message })
      else setFormError(mapped.message)
      return
    }

    setPhase('uploading')
    setProgress(null)
    const controller = new AbortController()
    abortRef.current = controller
    try {
      await uploadApk(
        target.uploadUrl,
        file,
        target.contentType || APK_CONTENT_TYPE,
        (percent, loaded) => setProgress({ percent, loaded }),
        { signal: controller.signal },
      )
    } catch (error) {
      setPhase('idle')
      setProgress(null)
      const message = error instanceof Error ? error.message : 'The upload failed.'
      setFormError(
        message === UPLOAD_CANCELLED_MESSAGE
          ? 'Upload cancelled. Nothing was saved.'
          : `${message} Nothing was saved; try again.`,
      )
      return
    } finally {
      abortRef.current = null
    }

    const done = { storageKey: target.storageKey, sha256: checksum }
    setUploaded(done)
    await save(done)
  }

  function cancelUpload() {
    abortRef.current?.abort()
  }

  function startOver() {
    setUploaded(null)
    setFormError(null)
    setProgress(null)
  }

  function requestClose(next: boolean) {
    if (next) {
      onOpenChange(true)
      return
    }
    if (phase === 'uploading') {
      if (!window.confirm('An APK is still uploading. Cancel the upload and close?'))
        return
      cancelUpload()
    } else if (busy) {
      return
    } else if (
      dirty &&
      !window.confirm('This APK has not been saved. Close without saving?')
    ) {
      return
    }
    onOpenChange(false)
  }

  const previewName = values.appName.trim() || parsed?.appName || APP_NAMES[values.app]
  const showPreview = Boolean(values.file && !errors.file && (parsed || parseNote))

  return (
    <Sheet open={open} onOpenChange={requestClose}>
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 sm:max-w-xl"
        aria-label="Upload new APK"
      >
        <SheetHeader>
          <SheetTitle>Upload new APK</SheetTitle>
          <SheetDescription>
            The file goes straight to storage. Builds are never deleted; a broken one
            can be disabled later.
          </SheetDescription>
        </SheetHeader>

        <form
          id="upload-release-form"
          noValidate
          className="-my-1.5 min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-1.5"
          onSubmit={(event) => {
            event.preventDefault()
            void submit()
          }}
        >
          <fieldset className="space-y-2" disabled={locked}>
            <legend className="text-body-strong">App</legend>
            <div
              role="radiogroup"
              aria-label="App"
              className="inline-flex max-w-full flex-wrap rounded-md border border-border bg-surface-muted p-0.5"
            >
              {APP_TYPES.map((app) => {
                const selected = values.app === app
                return (
                  <button
                    key={app}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={locked}
                    onClick={() => set('app', app)}
                    className={cn(
                      'inline-flex touch-target items-center rounded-sm px-4 text-body font-medium transition-colors disabled:cursor-not-allowed',
                      'outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                      selected
                        ? 'bg-primary text-primary-foreground shadow-xs'
                        : 'text-foreground-muted hover:text-foreground',
                    )}
                  >
                    {APP_NAMES[app]}
                  </button>
                )
              })}
            </div>
          </fieldset>

          <ApkDropzone
            file={values.file}
            error={errors.file}
            parsing={parsing}
            disabled={locked}
            onChoose={(file) => void chooseFile(file)}
            onClear={clearFile}
          />

          {showPreview ? (
            <div
              className="flex items-start gap-3 rounded-md border border-border bg-surface-muted p-3"
              data-testid="apk-preview"
            >
              <PackageCheck
                className="mt-0.5 size-5 shrink-0 text-primary"
                aria-hidden="true"
              />
              <div className="min-w-0 space-y-0.5">
                <p className="text-body font-medium wrap-anywhere text-foreground">
                  {previewName} · v{values.versionName.trim() || '?'} (Code{' '}
                  {values.versionCode.trim() || '?'})
                </p>
                <p className="font-mono text-caption wrap-anywhere text-foreground-muted">
                  {parsed?.packageName ?? 'Package name not read'}
                </p>
                {parseNote ? (
                  <p className="text-caption text-foreground-muted">{parseNote}</p>
                ) : (
                  <p className="text-caption text-foreground-muted">
                    Read from the APK. Check the details below before uploading.
                  </p>
                )}
              </div>
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              id="release-version-name"
              label="Version name"
              required
              hint="For example 1.2.0"
              error={errors.versionName}
            >
              <Input
                id="release-version-name"
                value={values.versionName}
                disabled={locked}
                autoComplete="off"
                inputMode="decimal"
                aria-invalid={Boolean(errors.versionName)}
                aria-describedby={
                  errors.versionName
                    ? 'release-version-name-error'
                    : 'release-version-name-hint'
                }
                onChange={(event) => set('versionName', event.target.value)}
              />
            </FormField>
            <FormField
              id="release-version-code"
              label="Version code"
              required
              hint="The build number, for example 12"
              error={errors.versionCode}
            >
              <Input
                id="release-version-code"
                value={values.versionCode}
                disabled={locked}
                autoComplete="off"
                inputMode="numeric"
                aria-invalid={Boolean(errors.versionCode)}
                aria-describedby={
                  errors.versionCode
                    ? 'release-version-code-error'
                    : 'release-version-code-hint'
                }
                onChange={(event) => set('versionCode', event.target.value)}
              />
            </FormField>
            <FormField
              id="release-app-name"
              label="App name"
              hint={`Left empty, it is saved as "${APP_NAMES[values.app]}"`}
              error={errors.appName}
            >
              <Input
                id="release-app-name"
                value={values.appName}
                disabled={busy}
                autoComplete="off"
                aria-invalid={Boolean(errors.appName)}
                aria-describedby={
                  errors.appName ? 'release-app-name-error' : 'release-app-name-hint'
                }
                onChange={(event) => set('appName', event.target.value)}
              />
            </FormField>
            <FormField
              id="release-min-os"
              label="Minimum Android version"
              hint="For example Android 8.0+"
              error={errors.minOsVersion}
            >
              <Input
                id="release-min-os"
                value={values.minOsVersion}
                disabled={busy}
                autoComplete="off"
                aria-invalid={Boolean(errors.minOsVersion)}
                aria-describedby={
                  errors.minOsVersion ? 'release-min-os-error' : 'release-min-os-hint'
                }
                onChange={(event) => set('minOsVersion', event.target.value)}
              />
            </FormField>
          </div>

          <FormField
            id="release-notes"
            label="Release notes"
            hint="What changed in this build. Shown to admins only."
          >
            <Textarea
              id="release-notes"
              rows={4}
              value={values.releaseNotes}
              disabled={busy}
              aria-describedby="release-notes-hint"
              onChange={(event) => set('releaseNotes', event.target.value)}
            />
          </FormField>

          <div className="flex items-start justify-between gap-4 rounded-md border border-border p-3">
            <div className="space-y-0.5">
              <label htmlFor="release-set-live" className="text-body-strong">
                Set as live download immediately
              </label>
              <p
                id="release-set-live-hint"
                className="text-caption text-foreground-muted"
              >
                {setAsLive
                  ? `New downloads of ${APP_NAMES[values.app]} get this build as soon as it is saved.`
                  : 'Saved as an extra build. You can make it live later from the table.'}
              </p>
            </div>
            <Switch
              id="release-set-live"
              checked={setAsLive}
              disabled={busy}
              aria-describedby="release-set-live-hint"
              onCheckedChange={setSetAsLive}
            />
          </div>

          {warnings.length > 0 ? (
            <ul
              className="space-y-1.5 rounded-md border border-warning bg-warning-soft p-3 text-caption text-warning-foreground"
              data-testid="upload-warnings"
            >
              {warnings.map((warning) => (
                <li key={warning} className="flex gap-2">
                  <AlertTriangle
                    className="mt-0.5 size-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{warning}</span>
                </li>
              ))}
            </ul>
          ) : null}

          {formError ? (
            <Alert variant="destructive" role="alert">
              <AlertTitle>
                {uploaded ? 'Saved to storage, not yet released' : 'Not uploaded'}
              </AlertTitle>
              <AlertDescription>{formError}</AlertDescription>
            </Alert>
          ) : null}
        </form>

        <div className="space-y-3 border-t border-border px-4 py-4">
          {busy ? (
            <Progress phase={phase} progress={progress} file={values.file} />
          ) : null}
          <div className="flex flex-wrap gap-2">
            {phase === 'uploading' ? (
              /*
               * ⚠️ Own `key`, and the click's default is stopped. Cancelling
               * settles the upload, the footer swaps to "Upload and save" (a
               * submit button) in this same slot, and React would otherwise
               * reuse this <button> — the browser then finishes the click on a
               * submit button and starts a second upload (found in AR2).
               */
              <Button
                key="cancel-upload"
                type="button"
                variant="outline"
                onClick={(event) => {
                  event.preventDefault()
                  cancelUpload()
                }}
              >
                Cancel upload
              </Button>
            ) : (
              <>
                <Button
                  key="submit-upload"
                  type="submit"
                  form="upload-release-form"
                  disabled={busy || parsing}
                >
                  {busy ? (
                    <Loader2 className="animate-spin" aria-hidden="true" />
                  ) : null}
                  {uploaded ? 'Retry saving' : 'Upload and save'}
                </Button>
                {uploaded && !busy ? (
                  <Button type="button" variant="outline" onClick={startOver}>
                    Start over
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => requestClose(false)}
                >
                  Close
                </Button>
              </>
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  )
}

function ApkDropzone({
  file,
  error,
  parsing,
  disabled,
  onChoose,
  onClear,
}: {
  file: File | null
  error: string | undefined
  parsing: boolean
  disabled: boolean
  onChoose: (file: File | null) => void
  onClear: () => void
}) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)

  function drop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    setOver(false)
    if (disabled) return
    onChoose(event.dataTransfer.files[0] ?? null)
  }

  return (
    <div className="space-y-2">
      <p id={`${id}-label`} className="text-body-strong">
        APK file
        <span className="text-danger" aria-hidden="true">
          {' *'}
        </span>
      </p>
      <div
        onDragOver={(event) => {
          event.preventDefault()
          if (!disabled) setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
        className={cn(
          'flex flex-wrap items-center gap-3 rounded-md border border-dashed p-4 text-left',
          over ? 'border-primary bg-primary-soft' : 'border-border',
          error ? 'border-danger' : null,
        )}
        data-testid="apk-dropzone"
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-surface-muted">
          {parsing ? (
            <Loader2
              className="size-5 animate-spin text-foreground-muted"
              aria-hidden="true"
            />
          ) : (
            <FileUp className="size-5 text-foreground-muted" aria-hidden="true" />
          )}
        </span>
        <div className="min-w-0 flex-1 basis-40 space-y-0.5">
          <p className="text-body wrap-anywhere text-foreground">
            {file ? file.name : 'Drop the .apk here, or choose it'}
          </p>
          <p className="text-caption text-foreground-muted" aria-live="polite">
            {parsing
              ? 'Reading the APK…'
              : file
                ? formatBytes(file.size)
                : 'Up to 300 MB. The name and version are read from the file.'}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            aria-describedby={`${id}-label`}
            onClick={() => input.current?.click()}
          >
            {file ? 'Replace' : 'Choose APK'}
          </Button>
          {file && !disabled ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Remove file"
              onClick={onClear}
            >
              <X aria-hidden="true" />
            </Button>
          ) : null}
        </div>
        <input
          ref={input}
          type="file"
          className="sr-only"
          tabIndex={-1}
          aria-label="APK file"
          accept=".apk,application/vnd.android.package-archive"
          onChange={(event) => {
            onChoose(event.target.files?.[0] ?? null)
            event.target.value = ''
          }}
        />
      </div>
      {error ? (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      ) : null}
    </div>
  )
}

const PHASE_LABEL: Record<Exclude<Phase, 'idle' | 'uploading'>, string> = {
  checking: 'Checking the file…',
  presigning: 'Checking the version is free…',
  saving: 'Saving the release…',
}

function Progress({
  phase,
  progress,
  file,
}: {
  phase: Phase
  progress: { percent: number; loaded: number } | null
  file: File | null
}) {
  if (phase !== 'uploading') {
    return (
      <p
        role="status"
        className="flex items-center gap-2 text-caption text-foreground-muted"
      >
        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        {PHASE_LABEL[phase as keyof typeof PHASE_LABEL]}
      </p>
    )
  }
  /*
   * ⚠️ Indeterminate until the first progress event: some uploads report none
   * (the mock service worker never does — measured in AR0).
   */
  const known = progress !== null
  return (
    <div role="status" className="space-y-1" data-testid="upload-progress">
      <div
        className="h-2 overflow-hidden rounded-full bg-surface-muted"
        role="progressbar"
        aria-label="Upload progress"
        aria-valuemin={0}
        aria-valuemax={100}
        {...(known ? { 'aria-valuenow': progress.percent } : {})}
      >
        <div
          className={cn('h-full bg-primary', known ? null : 'w-1/3 animate-pulse')}
          style={known ? { width: `${progress.percent}%` } : undefined}
        />
      </div>
      <p className="text-caption text-foreground-muted tabular-nums">
        {known
          ? `Uploading… ${progress.percent}% · ${formatBytes(progress.loaded)} of ${formatBytes(file?.size ?? 0)}`
          : 'Uploading…'}
      </p>
    </div>
  )
}
