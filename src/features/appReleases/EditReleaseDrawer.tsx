import { Lock } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { isAppError } from '@/api/errors'
import { FormField } from '@/components/form'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { resolveStatus } from '@/lib/status'
import {
  APP_NAMES,
  APP_RELEASE_STATUSES,
  RELEASE_ERROR_CODES,
  releaseLabel,
  type AppRelease,
  type AppReleaseStatus,
  type UpdateAppReleaseRequest,
} from '@/types/appReleases'

import { useUpdateAppRelease } from './useAppReleases'

/**
 * Edit one build's details and status (plan.md AR3, guide §4.5).
 *
 * Sends only the fields that changed. The version, code, file and app can
 * never change: they are what the stored file is.
 *
 * ⚠️ The live build's status is locked (D9): the server refuses DISABLED or
 * DRAFT on it with `CANNOT_DISABLE_LATEST_RELEASE`, because the landing page
 * would have nothing to serve. The message is still mapped in case the row
 * changed under us.
 */

const STATUS_HINT: Record<AppReleaseStatus, string> = {
  ACTIVE: 'Can be downloaded from its own link, and can be made live.',
  DRAFT: 'Kept for testing. Its download link does not work.',
  DISABLED: 'Pulled, for example a broken build. Its download link does not work.',
}

const LOCKED_HINT = 'Promote another version first before disabling this release.'

interface Values {
  appName: string
  releaseNotes: string
  minOsVersion: string
  status: AppReleaseStatus
  isMandatory: boolean
}

function initial(release: AppRelease): Values {
  return {
    appName: release.appName ?? '',
    releaseNotes: release.releaseNotes ?? '',
    minOsVersion: release.minOsVersion ?? '',
    status: release.status,
    isMandatory: release.isMandatory,
  }
}

function changes(release: AppRelease, values: Values): UpdateAppReleaseRequest {
  const start = initial(release)
  const out: {
    -readonly [K in keyof UpdateAppReleaseRequest]: UpdateAppReleaseRequest[K]
  } = {}
  if (values.appName.trim() !== start.appName.trim()) {
    out.appName = values.appName.trim() || null
  }
  if (values.releaseNotes.trim() !== start.releaseNotes.trim()) {
    out.releaseNotes = values.releaseNotes.trim() || null
  }
  if (values.minOsVersion.trim() !== start.minOsVersion.trim()) {
    out.minOsVersion = values.minOsVersion.trim() || null
  }
  if (values.status !== start.status) out.status = values.status
  if (values.isMandatory !== start.isMandatory) out.isMandatory = values.isMandatory
  return out
}

export function EditReleaseDrawer({
  release,
  onClose,
}: {
  /** The row to edit; `null` closes the drawer. The page remounts per row. */
  release: AppRelease | null
  onClose: () => void
}) {
  const [values, setValues] = useState<Values | null>(release ? initial(release) : null)
  const [error, setError] = useState<string | null>(null)
  const update = useUpdateAppRelease()

  const patch = release && values ? changes(release, values) : {}
  const dirty = Object.keys(patch).length > 0

  function set<K extends keyof Values>(key: K, value: Values[K]) {
    setValues((current) => (current ? { ...current, [key]: value } : current))
    setError(null)
  }

  function close(next: boolean) {
    if (next || update.isPending) return
    if (dirty && !window.confirm('Your changes are not saved. Close without saving?'))
      return
    onClose()
  }

  async function save() {
    if (!release || !dirty) return
    if (values && values.appName.trim().length > 100) {
      setError('Keep the app name under 100 characters.')
      return
    }
    try {
      const saved = await update.mutateAsync({ id: release.id, payload: patch })
      toast.success(`${releaseLabel(saved)} is updated.`)
      onClose()
    } catch (caught) {
      if (
        isAppError(caught) &&
        caught.serverCode === RELEASE_ERROR_CODES.cannotDisableLatest
      ) {
        setError(`This is the live build. ${LOCKED_HINT}`)
        return
      }
      setError(
        isAppError(caught)
          ? caught.message
          : 'The changes could not be saved. Try again.',
      )
    }
  }

  const locked = release?.isLatest ?? false

  return (
    <Sheet open={release !== null} onOpenChange={close}>
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 sm:max-w-lg"
        aria-label="Edit release"
      >
        <SheetHeader>
          <SheetTitle className="wrap-anywhere">
            {release ? `Edit ${releaseLabel(release)}` : 'Edit release'}
          </SheetTitle>
          <SheetDescription className="wrap-anywhere">
            {release
              ? `${release.packageName ?? release.fileName}. The file, version and code can't be changed.`
              : null}
          </SheetDescription>
        </SheetHeader>

        {release && values ? (
          <form
            id="edit-release-form"
            noValidate
            className="-my-1.5 min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-1.5"
            onSubmit={(event) => {
              event.preventDefault()
              void save()
            }}
          >
            <FormField
              id="edit-release-status"
              label="Status"
              hint={locked ? LOCKED_HINT : STATUS_HINT[values.status]}
            >
              <Select
                value={values.status}
                disabled={locked || update.isPending}
                onValueChange={(value) => set('status', value as AppReleaseStatus)}
              >
                <SelectTrigger
                  id="edit-release-status"
                  className="w-full"
                  aria-describedby="edit-release-status-hint"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {APP_RELEASE_STATUSES.map((status) => (
                    <SelectItem key={status} value={status}>
                      {resolveStatus('appRelease', status).label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            {locked ? (
              <p
                className="-mt-3 flex items-center gap-1.5 text-caption text-foreground-muted"
                data-testid="status-locked"
              >
                <Lock className="size-3.5" aria-hidden="true" />
                Live build: its status is locked.
              </p>
            ) : null}

            <FormField
              id="edit-release-app-name"
              label="App name"
              hint={`Left empty, it is shown as "${APP_NAMES[release.appType]}"`}
            >
              <Input
                id="edit-release-app-name"
                value={values.appName}
                disabled={update.isPending}
                autoComplete="off"
                aria-describedby="edit-release-app-name-hint"
                onChange={(event) => set('appName', event.target.value)}
              />
            </FormField>

            <FormField
              id="edit-release-min-os"
              label="Minimum Android version"
              hint="For example Android 8.0+"
            >
              <Input
                id="edit-release-min-os"
                value={values.minOsVersion}
                disabled={update.isPending}
                autoComplete="off"
                aria-describedby="edit-release-min-os-hint"
                onChange={(event) => set('minOsVersion', event.target.value)}
              />
            </FormField>

            <FormField
              id="edit-release-notes"
              label="Release notes"
              hint="What changed in this build. Shown to admins only."
            >
              <Textarea
                id="edit-release-notes"
                rows={5}
                value={values.releaseNotes}
                disabled={update.isPending}
                aria-describedby="edit-release-notes-hint"
                onChange={(event) => set('releaseNotes', event.target.value)}
              />
            </FormField>

            <div className="flex items-start justify-between gap-4 rounded-md border border-border p-3">
              <div className="space-y-0.5">
                <label htmlFor="edit-release-mandatory" className="text-body-strong">
                  Mandatory update
                </label>
                <p
                  id="edit-release-mandatory-hint"
                  className="text-caption text-foreground-muted"
                >
                  Marks this build as one users must install. Stored with the release;
                  whether the apps act on it is up to them.
                </p>
              </div>
              <Switch
                id="edit-release-mandatory"
                checked={values.isMandatory}
                disabled={update.isPending}
                aria-describedby="edit-release-mandatory-hint"
                onCheckedChange={(checked) => set('isMandatory', checked)}
              />
            </div>

            {error ? (
              <Alert variant="destructive" role="alert">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
          </form>
        ) : null}

        <div className="flex flex-wrap gap-2 border-t border-border px-4 py-4">
          <Button
            type="submit"
            form="edit-release-form"
            disabled={!dirty}
            loading={update.isPending}
          >
            Save changes
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={update.isPending}
            onClick={() => close(false)}
          >
            Cancel
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}
