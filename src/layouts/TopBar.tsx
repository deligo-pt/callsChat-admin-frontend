import { Bell, LogOut, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router'

import { ROUTES } from '@/app/routes'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Separator } from '@/components/ui/separator'
import { SidebarTrigger } from '@/components/ui/sidebar'
import { env } from '@/env'
import { cn } from '@/lib/cn'

import { CommandMenu } from './CommandMenu'
import { ThemeSwitch } from './ThemeSwitch'
import { getInitials } from './userInitials'

export interface TopBarProps {
  adminName: string
  adminRole: string
  onSignOut?: () => void
  /** Unread operational alerts. */
  notificationCount?: number
  className?: string
}

const ENV_BADGE: Readonly<Record<string, string>> = {
  local: 'bg-neutral-soft text-neutral-foreground',
  development: 'bg-info-soft text-info-foreground',
  staging: 'bg-warning text-foreground',
  production: 'bg-danger-soft text-danger-foreground',
}

export function TopBar({
  adminName,
  adminRole,
  onSignOut,
  notificationCount = 0,
  className,
}: TopBarProps) {
  const label = env.VITE_ENV_LABEL
  const initials = getInitials(adminName)

  return (
    <header
      className={cn(
        'z-40 flex h-16 shrink-0 items-center gap-3 border-b border-border/60 bg-background/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/60 sm:gap-4 lg:px-6',
        className,
      )}
    >
      <SidebarTrigger className="-ml-1" />
      <Separator orientation="vertical" className="h-5" />

      {label !== 'production' ? (
        <span
          className={cn(
            'hidden shrink-0 rounded-sm px-2 py-0.5 text-overline uppercase sm:inline-flex',
            ENV_BADGE[label] ?? ENV_BADGE['local'],
          )}
        >
          {label}
        </span>
      ) : null}

      <span
        className="hidden shrink-0 font-mono text-caption text-foreground-muted sm:inline-flex"
        title={__APP_COMMIT__ ? `Build ${__APP_VERSION__} (${__APP_COMMIT__})` : `Build ${__APP_VERSION__}`}
      >
        v{__APP_VERSION__}
        {__APP_COMMIT__ ? ` · ${__APP_COMMIT__}` : ''}
      </span>

      <div className="min-w-0 flex-1" />

      <div className="flex shrink-0 items-center gap-2">
        <CommandMenu />
        <ThemeSwitch />

        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Alerts"
          className="relative rounded-full"
        >
          <Bell className="size-4" />
          {notificationCount > 0 ? (
            <span
              className="absolute top-0.5 right-0.5 flex size-4 items-center justify-center rounded-full bg-danger text-overline text-foreground-inverse"
              aria-label={`${notificationCount} unread alerts`}
            >
              {notificationCount > 9 ? '9+' : notificationCount}
            </span>
          ) : null}
        </Button>

        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Account menu"
              className="relative size-8 rounded-full"
            >
              <Avatar className="size-8">
                <AvatarFallback className="text-caption font-medium">
                  {initials}
                </AvatarFallback>
              </Avatar>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56" forceMount>
            <DropdownMenuLabel className="font-normal">
              <div className="flex flex-col space-y-1">
                <span className="truncate text-body-strong">{adminName}</span>
                <span className="truncate text-caption text-foreground-muted">
                  {adminRole || 'Administrator'}
                </span>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link to={ROUTES.account}>
                <ShieldCheck /> Account &amp; security
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem {...(onSignOut ? { onSelect: onSignOut } : {})}>
              <LogOut /> Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}
