import {
  AlertTriangle,
  Flag,
  KeyRound,
  Rocket,
  Scale,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import { useState } from 'react'

import { PERMISSIONS } from '@/auth/permissions'
import { useAuth } from '@/auth/useAuth'
import { CopyableId, DateTime } from '@/components/display'
import { ErrorState, LoadingState } from '@/components/feedback'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { cn } from '@/lib/cn'
import { useActorName } from '@/lib/hooks/useActorName'
import type {
  BootstrapAppType,
  BootstrapConfig,
  BootstrapPlatform,
} from '@/types/bootstrap'

import { activeDangers } from './evaluate'
import { APP_TYPE_LABEL, PLATFORM_LABEL, recordLabel } from './labels'
import { FeatureFlagsCard } from './FeatureFlagsCard'
import { LegalCard } from './LegalCard'
import { MaintenanceCard } from './MaintenanceCard'
import { ReleasePolicyCard } from './ReleasePolicyCard'
import { SessionCard } from './SessionCard'
import {
  useBootstrapAppType,
  useBootstrapPlatform,
  useBootstrapQuery,
} from './useBootstrap'

/**
 * Bootstrap Configuration — `/settings/bootstrap` (plan.md §5.1).
 *
 * Fully editable since B3. The three switches that can stop the product —
 * maintenance mode, force update, force logout — go through
 * `ConfirmActionDialog` on the way **on** and send immediately on the way
 * **off**: restoring service should never be harder than breaking it.
 *
 * This is the record every mobile client reads before it renders anything, and
 * two facts about it shape the whole screen:
 *
 * 1. **A save is live, globally, on the next request** — verified: a write was
 *    visible on the unauthenticated public endpoint immediately. There is no
 *    draft and no staging, so nothing here may look like one.
 * 2. **Nothing prevents two operators overwriting each other** (§3.5). The
 *    status line carrying `configVersion`, `updatedAt` and `updatedBy` is the
 *    only defence, which is why it is at the top rather than in a footer.
 */

/** Copy for the LIVE NOW banner, per switch. */
const DANGER_COPY: Readonly<Record<string, string>> = {
  maintenanceMode: 'Maintenance mode is on — every client shows a full-screen notice.',
  forceUpdate: 'Emergency force update is on — every client is blocked behind it.',
  forceLogout: 'Global force logout is on — every session is being destroyed.',
}

/**
 * Which app edition is being configured.
 *
 * ⚠️ **Deliberately heavier than `PlatformSwitch`**, which it sits beside.
 *
 * The two controls are the same mechanism, but the consequences are not
 * symmetric: picking the wrong platform shows an operator a record that is
 * merely wrong, while picking the wrong app puts them on
 * `ANDROID/PERSONAL` — the only one of the four records that is live in
 * production (plan.md §2.1, §4.2). Two identical twins invite the eye to skip
 * one, so this one is larger, labelled, and reads as the primary choice.
 *
 * The label is rendered rather than implied by a highlighted segment: a typo'd
 * `?appType=` falls back to Personal silently (see `useBootstrapAppType`), and
 * a highlight alone does not tell an operator which fallback they landed on.
 */
function AppTypeSwitch({
  appType,
  appTypes,
  onSelect,
}: {
  appType: BootstrapAppType
  appTypes: readonly BootstrapAppType[]
  onSelect: (next: BootstrapAppType) => void
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
      <span className="text-overline text-foreground-muted">App</span>
      <div
        role="group"
        aria-label="App"
        className="inline-flex rounded-md border border-border bg-surface-muted p-0.5"
      >
        {appTypes.map((value) => {
          const selected = value === appType
          return (
            <button
              key={value}
              type="button"
              aria-pressed={selected}
              onClick={() => onSelect(value)}
              className={cn(
                'touch-target rounded-sm px-5 text-body font-medium transition-colors',
                'outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                selected
                  ? 'bg-primary text-primary-foreground shadow-xs'
                  : 'text-foreground-muted hover:text-foreground',
              )}
            >
              {APP_TYPE_LABEL[value]}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function PlatformSwitch({
  platform,
  platforms,
  onSelect,
}: {
  platform: BootstrapPlatform
  platforms: readonly BootstrapPlatform[]
  onSelect: (next: BootstrapPlatform) => void
}) {
  return (
    /*
     * A URL-backed segmented control, not a Radix `Tabs`.
     *
     * The platform has to deep-link, survive a reload and be pasteable
     * (§4.1), and `Tabs` owns its own state — wiring it to the URL means
     * fighting it. Two buttons and a query parameter say the same thing with
     * nothing to keep in sync.
     */
    <div
      role="group"
      aria-label="Platform"
      className="inline-flex rounded-md border border-border bg-surface-muted p-0.5"
    >
      {platforms.map((value) => {
        const selected = value === platform
        return (
          <button
            key={value}
            type="button"
            aria-pressed={selected}
            onClick={() => onSelect(value)}
            className={cn(
              'touch-target rounded-sm px-4 text-body transition-colors',
              'outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
              selected
                ? 'bg-surface text-foreground shadow-xs'
                : 'text-foreground-muted hover:text-foreground',
            )}
          >
            {PLATFORM_LABEL[value]}
          </button>
        )
      })}
    </div>
  )
}

/**
 * Who changed it, when, and which revision this is.
 *
 * Not decoration. `configVersion` is the only signal that somebody else wrote
 * while this tab was open (§3.5).
 *
 * `updatedBy` is a **bare id** on the wire. `useActorName` resolves it where it
 * can — from the signed-in admin at no cost, then from the staff directory — and
 * falls back to the copyable id, which is still the only traceable thing when no
 * name is available. The panel never *guesses* a name (§3.6); it either knows
 * one or shows the id.
 */
function StatusLine({ config }: { config: BootstrapConfig }) {
  const actorName = useActorName()(config.updatedBy)

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-caption text-foreground-muted">
      {/*
       * ⚠️ Names the record before the revision number.
       *
       * "Revision 71" is meaningless without knowing whose revision — and with
       * four records behind one screen, an operator reading a stale tab has no
       * other way to tell which one they are about to write to (§4.2). It is
       * read from `config`, not from the switcher state, so it reports what was
       * actually fetched rather than what was requested.
       */}
      <span className="font-medium text-foreground">{recordLabel(config)}</span>
      <span aria-hidden="true">·</span>
      <span className="tabular">Revision {config.configVersion}</span>
      <span aria-hidden="true">·</span>
      <span>
        Changed <DateTime value={config.updatedAt} relative />
      </span>
      <span aria-hidden="true">·</span>
      {config.updatedBy ? (
        <span className="flex min-w-0 items-center gap-1.5">
          by{' '}
          {actorName ? (
            <span className="font-medium text-foreground">{actorName}</span>
          ) : (
            <CopyableId value={config.updatedBy} />
          )}
        </span>
      ) : (
        <span>never changed from this panel</span>
      )}
    </div>
  )
}

type BootstrapSectionId = 'maintenance' | 'release' | 'flags' | 'legal' | 'session'

const BOOTSTRAP_SECTIONS: readonly {
  id: BootstrapSectionId
  label: string
  icon: LucideIcon
}[] = [
  { id: 'maintenance', label: 'Maintenance', icon: Wrench },
  { id: 'release', label: 'Release policy', icon: Rocket },
  { id: 'flags', label: 'Feature flags', icon: Flag },
  { id: 'legal', label: 'Platform & legal', icon: Scale },
  { id: 'session', label: 'Session', icon: KeyRound },
]

export function BootstrapTab() {
  const { can } = useAuth()
  const canEdit = can(PERMISSIONS.configurationConfigure)
  const { platform, setPlatform, platforms } = useBootstrapPlatform()
  const { appType, setAppType, appTypes } = useBootstrapAppType()
  const query = useBootstrapQuery(platform, appType)
  const [activeSection, setActiveSection] = useState<BootstrapSectionId>('maintenance')

  if (query.isPending) return <LoadingState variant="form" />

  if (query.isError || !query.data) {
    return (
      <ErrorState
        title="Bootstrap configuration could not be loaded"
        description="The configuration your mobile clients read did not load. Nothing has been changed."
        onRetry={() => void query.refetch()}
      />
    )
  }

  const config = query.data
  const dangers = activeDangers(config)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <AppTypeSwitch appType={appType} appTypes={appTypes} onSelect={setAppType} />
          <PlatformSwitch
            platform={platform}
            platforms={platforms}
            onSelect={setPlatform}
          />
        </div>
        <StatusLine config={config} />
      </div>

      {/*
       * LIVE NOW. An operator arriving during an incident should not have to
       * read five cards to learn the product is down (§5.1).
       */}
      {dangers.length > 0 ? (
        <Alert variant="destructive">
          <AlertTriangle aria-hidden="true" />
          <AlertTitle>{recordLabel(config)} clients are affected right now</AlertTitle>
          <AlertDescription>
            <ul className="space-y-1">
              {dangers.map((danger) => (
                <li key={danger}>{DANGER_COPY[danger]}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}

      {/*
       * Two columns at `lg`, split by **how urgent the card is**, not by size.
       *
       * Six stacked cards made this the longest page in the panel, and the
       * cost was not scrolling — it was that the preview sat at the bottom,
       * far from the release policy it describes. An operator editing
       * `minSupportedVersion` could not see who that would force-update
       * without leaving the field.
       *
       * Left: what is affecting users right now — maintenance, the release
       * policy, sessions. Right: reference and the things that change slowly.
       * `items-start` so the columns do not stretch to match each other.
       *
       * Below `lg` it is one column in source order, which puts the urgent
       * cards first on a phone.
       */}
      {/* shadcn-admin Settings sub-nav (left) + single active card (right) */}
      <div className="flex flex-col gap-6 lg:flex-row lg:gap-8">
        <aside className="lg:w-52 lg:shrink-0">
          <nav
            aria-label="Bootstrap sections"
            className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:space-y-1 lg:overflow-visible lg:pb-0"
          >
            {BOOTSTRAP_SECTIONS.map((section) => {
              const Icon = section.icon
              const isActive = activeSection === section.id
              return (
                <button
                  key={section.id}
                  type="button"
                  onClick={() => setActiveSection(section.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={cn(
                    'inline-flex shrink-0 items-center gap-2 rounded-md px-3 py-2 text-left text-body font-medium transition-colors',
                    isActive
                      ? 'bg-surface-muted text-foreground'
                      : 'text-foreground-muted hover:bg-surface-muted/60 hover:text-foreground',
                  )}
                >
                  <Icon className="size-4 shrink-0" aria-hidden="true" />
                  <span>{section.label}</span>
                </button>
              )
            })}
          </nav>
        </aside>

        <div className="min-w-0 flex-1">
          {activeSection === 'maintenance' ? (
            <MaintenanceCard config={config} canEdit={canEdit} />
          ) : null}
          {activeSection === 'release' ? (
            <ReleasePolicyCard config={config} canEdit={canEdit} />
          ) : null}
          {activeSection === 'flags' ? (
            <FeatureFlagsCard config={config} canEdit={canEdit} />
          ) : null}
          {activeSection === 'legal' ? (
            <LegalCard config={config} canEdit={canEdit} />
          ) : null}
          {activeSection === 'session' ? (
            <SessionCard config={config} canEdit={canEdit} />
          ) : null}
        </div>
      </div>
    </div>
  )
}
