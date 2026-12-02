import {
  BadgeCheck,
  Banknote,
  ChevronRight,
  Gem,
  Megaphone,
  Settings2,
  Smartphone,
  Users,
  type LucideIcon,
} from 'lucide-react'
import type { CSSProperties } from 'react'
import { Link } from 'react-router'

import { ROUTES } from '@/app/routes'
import { PERMISSIONS, type Permission } from '@/auth/permissions'
import { useAuth } from '@/auth/useAuth'
import { cn } from '@/lib/cn'

import { DashboardSection } from './DashboardSection'

interface Shortcut {
  readonly label: string
  readonly to: string
  readonly icon: LucideIcon
  readonly permission: Permission
  readonly toneClass: string
}

const SHORTCUTS: readonly Shortcut[] = [
  {
    label: 'Users',
    to: ROUTES.users,
    icon: Users,
    permission: PERMISSIONS.usersView,
    toneClass: 'bg-primary-soft/75 text-primary-700 hover:bg-primary-soft',
  },
  {
    label: 'Verifications',
    to: ROUTES.verifications,
    icon: BadgeCheck,
    permission: PERMISSIONS.verificationsReview,
    toneClass: 'bg-warning-soft/80 text-warning-foreground hover:bg-warning-soft',
  },
  {
    label: 'Top-up requests',
    to: ROUTES.topUps,
    icon: Gem,
    permission: PERMISSIONS.walletsView,
    toneClass: 'bg-info-soft/80 text-info-foreground hover:bg-info-soft',
  },
  {
    label: 'Withdrawals',
    to: ROUTES.withdrawals,
    icon: Banknote,
    permission: PERMISSIONS.withdrawalsView,
    toneClass: 'bg-success-soft/80 text-success-foreground hover:bg-success-soft',
  },
  {
    label: 'Announcements',
    to: ROUTES.announcements,
    icon: Megaphone,
    permission: PERMISSIONS.notificationsBroadcast,
    toneClass: 'bg-locked-soft/80 text-locked-foreground hover:bg-locked-soft',
  },
  {
    label: 'App Releases',
    to: ROUTES.appReleases,
    icon: Smartphone,
    permission: PERMISSIONS.releasesView,
    toneClass: 'bg-primary-soft/75 text-primary-700 hover:bg-primary-soft',
  },
  {
    label: 'System settings',
    to: ROUTES.settings,
    icon: Settings2,
    permission: PERMISSIONS.configurationView,
    toneClass: 'bg-neutral-soft text-neutral-foreground hover:bg-surface-sunken',
  },
]

export function QuickActionsCard({
  className,
  style,
}: {
  className?: string | undefined
  style?: CSSProperties | undefined
}) {
  const { can } = useAuth()
  const visible = SHORTCUTS.filter((s) => can(s.permission))

  if (visible.length === 0) return null

  return (
    <DashboardSection
      title="Quick actions"
      description="Jump straight to frequent admin workflows."
      className={className}
      style={style}
    >
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((item) => {
          const Icon = item.icon
          return (
            <Link
              key={item.to}
              to={item.to}
              className={cn(
                'flex items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-body font-medium transition-colors',
                item.toneClass,
              )}
            >
              <span className="flex min-w-0 items-center gap-2">
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </span>
              <ChevronRight
                className="size-3.5 shrink-0 opacity-70"
                aria-hidden="true"
              />
            </Link>
          )
        })}
      </div>
    </DashboardSection>
  )
}
