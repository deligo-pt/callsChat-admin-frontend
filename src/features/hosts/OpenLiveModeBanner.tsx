import { useQuery } from '@tanstack/react-query'
import { Info } from 'lucide-react'
import { Link } from 'react-router'

import { queryKeys } from '@/api/queryKeys'
import { ROUTES } from '@/app/routes'
import { PERMISSIONS } from '@/auth/permissions'
import { useCan } from '@/auth/useAuth'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { fetchPublicConfig } from '@/features/settings/api'

/**
 * Says so on Host applications while Open Live Mode is on (plan.md HA2, §3.2).
 *
 * Read from the public `GET /system/config` rather than the admin settings
 * record: host reviewers may not hold the settings permission, and this
 * route needs none. The approval toggle invalidates it (guide §2.2), and the
 * panel's own save invalidates the query.
 *
 * Shows nothing while loading, on an error, when approval is on, or when the
 * backend doesn't report the flag — a missing banner is the safe default.
 */
export function OpenLiveModeBanner() {
  const canOpenSettings = useCan(PERMISSIONS.configurationView)
  const config = useQuery({
    queryKey: queryKeys.configuration.publicConfig,
    queryFn: ({ signal }) => fetchPublicConfig(signal),
    staleTime: 0,
    retry: false,
  })

  if (config.data?.liveStream?.requireHostApproval !== false) return null

  return (
    <Alert data-testid="open-live-mode-banner" className="border-info/40 bg-info-soft">
      <Info aria-hidden="true" />
      <AlertTitle>Open Live Mode is on</AlertTitle>
      <AlertDescription>
        <p>
          Users can go live without applying, and new applications are refused.
          Applications already pending below can still be reviewed.
        </p>
        {canOpenSettings ? (
          <Link
            to={ROUTES.settingsHostApproval}
            className="font-medium text-primary underline underline-offset-4"
          >
            Host approval settings
          </Link>
        ) : null}
      </AlertDescription>
    </Alert>
  )
}
