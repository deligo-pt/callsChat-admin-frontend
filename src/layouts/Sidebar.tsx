import {
  ChevronRight,
  ChevronsUpDown,
  Gem,
  Layers,
  LogOut,
  ShieldCheck,
  Users,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router'

import { ROUTES } from '@/app/routes'
import type { PermissionCheck } from '@/auth/permissions'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Sidebar as SidebarPrimitive,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarRail,
  useSidebar,
} from '@/components/ui/sidebar'
import { isProduction } from '@/env'
import { cn } from '@/lib/cn'

import {
  DESIGN_NAV_ITEM,
  NAV_SECTIONS,
  type NavChild,
  type NavItem,
  type NavSection,
} from './navigation'
import { getInitials } from './userInitials'

export interface AppSidebarProps {
  can: PermissionCheck
  adminName: string
  adminRole: string
  onSignOut?: () => void
  className?: string
}

const SECTION_ICONS: Readonly<Record<string, LucideIcon>> = {
  community: Users,
  diamonds: Gem,
  platform: Layers,
}

function isItemActive(item: NavItem, pathname: string): boolean {
  if (item.matchPrefix) return pathname.startsWith(item.matchPrefix)
  return pathname === item.to || pathname.startsWith(`${item.to}/`)
}

function isChildActive(child: NavChild, pathname: string): boolean {
  return pathname === child.to || pathname.startsWith(`${child.to}/`)
}

/**
 * shadcn-admin style collapsible inset sidebar with category-wise
 * collapsible parent dropdowns, icon-rail mode, and permission-filtered entries.
 */
export function Sidebar({
  can,
  adminName,
  adminRole,
  onSignOut,
  className,
}: AppSidebarProps) {
  const { pathname } = useLocation()
  const { isMobile, setOpenMobile } = useSidebar()
  const [openOverrides, setOpenOverrides] = useState<Readonly<Record<string, boolean>>>(
    {},
  )

  useEffect(() => {
    setOpenMobile(false)
  }, [pathname, setOpenMobile])

  function setOpen(key: string, open: boolean) {
    setOpenOverrides((current) => ({ ...current, [key]: open }))
  }

  const sections = NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter((item) => !item.permission || can(item.permission)),
  })).filter((section) => section.items.length > 0)

  function handleNavigate() {
    if (isMobile) {
      setOpenMobile(false)
    }
  }

  function renderDirectItem(item: NavItem) {
    const active = isItemActive(item, pathname)
    const Icon = item.icon

    return (
      <SidebarMenuItem key={item.to}>
        <SidebarMenuButton asChild isActive={active} tooltip={item.label}>
          <NavLink to={item.to} onClick={handleNavigate}>
            <Icon />
            <span>{item.label}</span>
          </NavLink>
        </SidebarMenuButton>
      </SidebarMenuItem>
    )
  }

  function renderParentItemWithChildren(item: NavItem) {
    const active = isItemActive(item, pathname)
    const Icon = item.icon
    const children = item.children?.filter(
      (child) => !child.permission || can(child.permission),
    )
    if (!children || children.length === 0) {
      return renderDirectItem(item)
    }

    const expanded = openOverrides[item.to] ?? active

    return (
      <Collapsible
        key={item.to}
        asChild
        open={expanded}
        onOpenChange={(next) => setOpen(item.to, next)}
        className="group/collapsible"
      >
        <SidebarMenuItem>
          <CollapsibleTrigger asChild>
            <SidebarMenuButton asChild isActive={active} tooltip={item.label}>
              <NavLink to={item.to} onClick={handleNavigate}>
                <Icon />
                <span>{item.label}</span>
                <ChevronRight
                  className={cn(
                    'ml-auto size-4 transition-transform duration-200',
                    expanded && 'rotate-90',
                  )}
                />
              </NavLink>
            </SidebarMenuButton>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <SidebarMenuSub>
              {children.map((child) => {
                const childActive = isChildActive(child, pathname)
                return (
                  <SidebarMenuSubItem key={child.to}>
                    <SidebarMenuSubButton asChild isActive={childActive}>
                      <NavLink to={child.to} onClick={handleNavigate}>
                        <span>{child.label}</span>
                      </NavLink>
                    </SidebarMenuSubButton>
                  </SidebarMenuSubItem>
                )
              })}
            </SidebarMenuSub>
          </CollapsibleContent>
        </SidebarMenuItem>
      </Collapsible>
    )
  }

  function renderCategoryDropdown(section: NavSection) {
    const directItems = section.items.filter(
      (item) => !item.children || item.children.length === 0,
    )
    const promotedItems = section.items.filter(
      (item) => item.children && item.children.length > 0,
    )

    const anyDirectActive = directItems.some((item) => isItemActive(item, pathname))
    const sectionKey = `section:${section.id}`
    const expanded = openOverrides[sectionKey] ?? anyDirectActive
    const CategoryIcon = SECTION_ICONS[section.id] ?? directItems[0]?.icon ?? Layers

    return [
      directItems.length > 0 ? (
        <Collapsible
          key={section.id}
          asChild
          open={expanded}
          onOpenChange={(next) => setOpen(sectionKey, next)}
          className="group/collapsible"
        >
          <SidebarMenuItem>
            <CollapsibleTrigger asChild>
              <SidebarMenuButton isActive={anyDirectActive} tooltip={section.label}>
                <CategoryIcon />
                <span>{section.label}</span>
                <ChevronRight
                  className={cn(
                    'ml-auto size-4 transition-transform duration-200',
                    expanded && 'rotate-90',
                  )}
                />
              </SidebarMenuButton>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <SidebarMenuSub>
                {directItems.map((item) => {
                  const active = isItemActive(item, pathname)
                  const Icon = item.icon
                  return (
                    <SidebarMenuSubItem key={item.to}>
                      <SidebarMenuSubButton asChild isActive={active}>
                        <NavLink to={item.to} onClick={handleNavigate}>
                          <Icon className="size-3.5" />
                          <span>{item.label}</span>
                        </NavLink>
                      </SidebarMenuSubButton>
                    </SidebarMenuSubItem>
                  )
                })}
              </SidebarMenuSub>
            </CollapsibleContent>
          </SidebarMenuItem>
        </Collapsible>
      ) : null,
      ...promotedItems.map((item) => renderParentItemWithChildren(item)),
    ]
  }

  const initials = getInitials(adminName)

  return (
    <SidebarPrimitive collapsible="icon" variant="inset" className={className}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              asChild
              className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
            >
              <Link to={ROUTES.dashboard} onClick={handleNavigate}>
                <div className="flex aspect-square size-8 items-center justify-center rounded-lg border border-border bg-card shadow-xs">
                  <img
                    src="/logo-mark.png"
                    alt=""
                    aria-hidden="true"
                    className="size-6 object-contain"
                  />
                </div>
                <div className="grid flex-1 text-left text-body leading-tight">
                  <span className="truncate font-semibold">CallsChat</span>
                  <span className="truncate text-caption text-sidebar-foreground/70">
                    Admin Console
                  </span>
                </div>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>General</SidebarGroupLabel>
          <SidebarMenu>
            {sections.map((section) =>
              section.items.length === 1
                ? renderDirectItem(section.items[0]!)
                : renderCategoryDropdown(section),
            )}
          </SidebarMenu>
        </SidebarGroup>

        {!isProduction ? (
          <SidebarGroup>
            <SidebarGroupLabel>Developer</SidebarGroupLabel>
            <SidebarMenu>{renderDirectItem(DESIGN_NAV_ITEM)}</SidebarMenu>
          </SidebarGroup>
        ) : null}
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton
                  size="lg"
                  className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
                >
                  <Avatar className="size-8 rounded-lg">
                    <AvatarFallback className="rounded-lg bg-sidebar-accent text-caption font-semibold text-sidebar-accent-foreground">
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                  <div className="grid flex-1 text-left text-body leading-tight">
                    <span className="truncate font-semibold">{adminName}</span>
                    <span className="truncate text-caption text-sidebar-foreground/70">
                      {adminRole || 'Administrator'}
                    </span>
                  </div>
                  <ChevronsUpDown className="ml-auto size-4" />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                className="w-(--radix-dropdown-menu-trigger-width) min-w-56 rounded-lg"
                side={isMobile ? 'bottom' : 'right'}
                align="end"
                sideOffset={4}
              >
                <DropdownMenuLabel className="p-0 font-normal">
                  <div className="flex items-center gap-2 px-1 py-1.5 text-left text-body">
                    <Avatar className="size-8 rounded-lg">
                      <AvatarFallback className="rounded-lg">{initials}</AvatarFallback>
                    </Avatar>
                    <div className="grid flex-1 text-left text-body leading-tight">
                      <span className="truncate font-semibold">{adminName}</span>
                      <span className="truncate text-caption text-foreground-muted">
                        {adminRole || 'Administrator'}
                      </span>
                    </div>
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link to={ROUTES.account} onClick={handleNavigate}>
                    <ShieldCheck />
                    Account &amp; security
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem {...(onSignOut ? { onSelect: onSignOut } : {})}>
                  <LogOut />
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>

      <SidebarRail />
    </SidebarPrimitive>
  )
}
