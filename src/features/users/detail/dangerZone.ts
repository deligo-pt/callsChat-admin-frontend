import type { UserDetail } from '@/types/identity'

/**
 * Who may see the Danger zone (root plan.md E2): a Super Admin, never on
 * their own account, never on another Super Admin. The server refuses both
 * anyway (they come back as blockers); hiding them keeps the page honest.
 */
export function canSeeDangerZone(
  user: UserDetail,
  admin: { id: string } | null,
  allowed: boolean,
): boolean {
  if (!allowed || !admin) return false
  if (admin.id === user.identity.id) return false
  return user.identity.role !== 'SUPER_ADMIN'
}
