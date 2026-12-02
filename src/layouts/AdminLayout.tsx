import { Outlet, useNavigate } from 'react-router'

import { ROUTES } from '@/app/routes'
import { useAuth } from '@/auth/useAuth'
import { MaintenanceBanner } from '@/components/feedback/MaintenanceBanner'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { ADMIN_ROLE_LABELS, adminDisplayName } from '@/types/identity'

import { Sidebar } from './Sidebar'
import { TopBar } from './TopBar'

/**
 * The authenticated application shell (shadcn-admin inset layout).
 *
 * Keeps `useAuth()`, permission-filtered navigation, `MaintenanceBanner`,
 * and `<Outlet />` behavior identical while upgrading the shell chrome.
 */
export function AdminLayout() {
  const { admin, can, signOut } = useAuth()
  const navigate = useNavigate()

  async function handleSignOut() {
    await signOut()
    await navigate(ROUTES.login, { replace: true })
  }

  const adminName = admin ? adminDisplayName(admin) : 'Signed-in admin'
  const adminRole = admin ? ADMIN_ROLE_LABELS[admin.role] : ''

  return (
    <SidebarProvider>
      <Sidebar
        can={can}
        adminName={adminName}
        adminRole={adminRole}
        onSignOut={() => void handleSignOut()}
      />

      <SidebarInset>
        <TopBar
          adminName={adminName}
          adminRole={adminRole}
          onSignOut={() => void handleSignOut()}
        />

        <MaintenanceBanner />

        <main className="min-w-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 lg:px-5 lg:py-5">
          <div className="w-full">
            <Outlet />
          </div>
        </main>
      </SidebarInset>
    </SidebarProvider>
  )
}
