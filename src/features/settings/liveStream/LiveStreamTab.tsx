import { PERMISSIONS } from '@/auth/permissions'
import { useAuth } from '@/auth/useAuth'
import { ErrorState, LoadingState } from '@/components/feedback'

import { useSettingsQuery } from '../useSettings'

import { HostApprovalCard } from './HostApprovalCard'
import { MinDurationCard } from './MinDurationCard'

/**
 * Settings → Host approval (plan.md HA1): `PATCH /admin/settings/live-stream`
 * writes both cards. Same singleton record as every other section, so it
 * reads the shared settings query.
 */
export function LiveStreamTab() {
  const { can } = useAuth()
  const canEdit = can(PERMISSIONS.configurationConfigure)
  const canSeeHosts = can(PERMISSIONS.hostApplicationsView)
  const query = useSettingsQuery()

  if (query.isPending) return <LoadingState variant="form" />
  const settings = query.data?.settings
  if (query.isError || !settings) {
    return (
      <ErrorState
        title="Settings could not be loaded"
        description="The host approval settings did not load. Nothing has been changed."
        onRetry={() => void query.refetch()}
      />
    )
  }

  return (
    <div className="space-y-6">
      <HostApprovalCard
        settings={settings}
        canEdit={canEdit}
        canSeeHosts={canSeeHosts}
      />
      <MinDurationCard settings={settings} canEdit={canEdit} />
    </div>
  )
}
