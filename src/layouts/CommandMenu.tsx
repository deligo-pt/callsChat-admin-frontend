import { ArrowRight, Laptop, Moon, Search, Sun } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'

import { useTheme } from '@/app/useTheme'
import { useAuth } from '@/auth/useAuth'
import { Button } from '@/components/ui/button'
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@/components/ui/command'
import { isProduction } from '@/env'

import { DESIGN_NAV_ITEM, NAV_SECTIONS } from './navigation'

/**
 * Client-side navigation & theme command palette (`⌘K` / `Ctrl+K`),
 * matching shadcn-admin's top-bar search trigger without calling any
 * missing backend search endpoint.
 */
export function CommandMenu() {
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  const { can } = useAuth()
  const { setTheme } = useTheme()

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'k' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault()
        setOpen((prev) => !prev)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  function runCommand(fn: () => void) {
    setOpen(false)
    fn()
  }

  const sections = NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter((item) => !item.permission || can(item.permission)),
  })).filter((section) => section.items.length > 0)

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
        className="relative h-8 w-8 justify-center px-0 text-foreground-muted sm:w-44 sm:justify-start sm:px-2.5 md:w-56"
        aria-label="Quick navigation search"
      >
        <Search className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="hidden text-caption sm:inline-flex">Search...</span>
        <kbd className="pointer-events-none ml-auto hidden h-5 items-center gap-0.5 rounded border bg-surface-muted px-1.5 font-mono text-[10px] font-medium text-foreground-muted select-none sm:inline-flex">
          <span className="text-xs">⌘</span>K
        </kbd>
      </Button>

      <CommandDialog open={open} onOpenChange={setOpen}>
        <CommandInput placeholder="Type a page or command..." />
        <CommandList>
          <CommandEmpty>No results found.</CommandEmpty>
          {sections.map((section) => (
            <CommandGroup key={section.id} heading={section.label}>
              {section.items.map((item) => {
                const Icon = item.icon
                const children = item.children?.filter(
                  (c) => !c.permission || can(c.permission),
                )
                return [
                  <CommandItem
                    key={item.to}
                    value={`${section.label} ${item.label}`}
                    onSelect={() => runCommand(() => void navigate(item.to))}
                  >
                    <Icon className="size-4 text-foreground-muted" />
                    <span>{item.label}</span>
                  </CommandItem>,
                  ...(children ?? []).map((child) => (
                    <CommandItem
                      key={child.to}
                      value={`${item.label} ${child.label}`}
                      onSelect={() => runCommand(() => void navigate(child.to))}
                    >
                      <ArrowRight className="size-3.5 text-foreground-muted" />
                      <span>
                        {item.label} / {child.label}
                      </span>
                    </CommandItem>
                  )),
                ]
              })}
            </CommandGroup>
          ))}

          {!isProduction ? (
            <CommandGroup heading="Developer">
              <CommandItem
                value={DESIGN_NAV_ITEM.label}
                onSelect={() => runCommand(() => void navigate(DESIGN_NAV_ITEM.to))}
              >
                <DESIGN_NAV_ITEM.icon className="size-4 text-foreground-muted" />
                <span>{DESIGN_NAV_ITEM.label}</span>
              </CommandItem>
            </CommandGroup>
          ) : null}

          <CommandSeparator />
          <CommandGroup heading="Theme">
            <CommandItem onSelect={() => runCommand(() => setTheme('light'))}>
              <Sun className="size-4" />
              <span>Light</span>
            </CommandItem>
            <CommandItem onSelect={() => runCommand(() => setTheme('dark'))}>
              <Moon className="size-4" />
              <span>Dark</span>
            </CommandItem>
            <CommandItem onSelect={() => runCommand(() => setTheme('system'))}>
              <Laptop className="size-4" />
              <span>System</span>
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </>
  )
}
