import { http, HttpResponse } from 'msw'

import {
  BPS_TOTAL,
  ECONOMY_PAGE_MAX,
  FEE_BPS_MAX,
  isPayoutMethod,
  type EconomyConfig,
  type FeeRule,
} from '@/types/commission'

import { currentMockAdmin } from './auth'
import { API_PREFIX, applyScenario, errorResponse, isEmptyScenario } from './shared'

/**
 * Commission & fees demo backend (plan.md PF0).
 *
 * Seeded from staging as measured on 2026-12-07 (plan.md §2): two versions,
 * three fee rules (no Rocket), no overrides, the all-time report. Read errors
 * copy the measured wording; write validation copies the guide (O1).
 *
 * ⚠️ Bare JSON on success, like the real routes. `GET /rates` itself is
 * answered by the dashboard mock from `currentMockEconomyConfig()`, so the
 * dashboard card and this page can never disagree.
 */

const BASE = `${API_PREFIX}/admin/economy`

const SUPER = {
  id: 'cmv80oug40000b9kzd52qpjds',
  email: 'admin@callschat.com',
  profile: { displayName: 'Super Administrator' },
}

const SEED_VERSIONS: readonly EconomyConfig[] = [
  {
    id: 'cmw34y6qc007301p6dk1udbpv',
    version: 2,
    payoutRateMinorPer100: 10_000,
    giftHostBps: 7500,
    giftPlatformBps: 2500,
    agencyCommissionSource: 'PLATFORM',
    minWithdrawDiamond: 500,
    maxWithdrawDiamond: 50_000,
    dailyWithdrawLimitDiamond: 100_000,
    withdrawFeeFlatMinor: 0,
    withdrawFeeBps: 100,
    isActive: true,
    effectiveFrom: '2026-11-05T05:59:16.883Z',
    createdByAdminId: SUPER.id,
    changeReason: 'Q4 2026 Rate Adjustment - 75% Host Share Promotion',
    createdAt: '2026-11-05T05:59:16.885Z',
    createdByAdmin: SUPER,
  },
  {
    id: 'cmw33zysk000301p6ajzbvimg',
    version: 1,
    payoutRateMinorPer100: 10_000,
    giftHostBps: 7000,
    giftPlatformBps: 3000,
    agencyCommissionSource: 'PLATFORM',
    minWithdrawDiamond: 1000,
    maxWithdrawDiamond: 100_000,
    dailyWithdrawLimitDiamond: 200_000,
    withdrawFeeFlatMinor: 0,
    withdrawFeeBps: 0,
    /* ⚠️ Still `true` on staging after v2 replaced it (plan.md O4). */
    isActive: true,
    effectiveFrom: '2026-11-05T05:32:40.282Z',
    createdByAdminId: null,
    changeReason: 'System initialization baseline version',
    createdAt: '2026-11-05T05:32:40.293Z',
    createdByAdmin: null,
  },
]

const SEED_FEE_RULES: readonly FeeRule[] = [
  {
    id: 'cmw34yrup007501p6fjeifi6o',
    method: 'BKASH',
    flatMinor: 1000,
    bps: 150,
    isActive: true,
    description: 'bKash MFS cashout fee: 10 BDT flat + 1.5%',
    updatedAt: '2026-11-05T05:59:44.257Z',
    updatedBy: SUPER.id,
  },
  {
    id: 'cmw34z0a8007701p6iid2i08d',
    method: 'NAGAD',
    flatMinor: 500,
    bps: 120,
    isActive: true,
    description: 'Nagad MFS cashout fee: 5 BDT flat + 1.2%',
    updatedAt: '2026-11-05T05:59:55.184Z',
    updatedBy: SUPER.id,
  },
  {
    id: 'cmw34z422007901p6in57n7d5',
    method: 'BANK',
    flatMinor: 2500,
    bps: 0,
    isActive: true,
    description: 'BEFTN/NPSB interbank settlement flat fee 25 BDT',
    updatedAt: '2026-11-05T06:00:00.074Z',
    updatedBy: SUPER.id,
  },
]

/** The Live hosts mock's rows, by profile id — the only hosts an override may target. */
const MOCK_HOSTS: Readonly<
  Record<
    string,
    { userId: string; displayName: string | null; username: string | null }
  >
> = {
  prof_123: { userId: 'usr_99', displayName: 'Alex Rivers', username: 'alexrivers' },
  prof_124: { userId: 'usr_100', displayName: null, username: null },
  prof_125: {
    userId: 'cmu2moelr0002zwvbz66ignv9',
    displayName: 'Mina Open',
    username: 'mina_live',
  },
}

interface MockOverride {
  id: string
  hostProfileId: string
  giftHostBps: number | null
  payoutRateMinorPer100: number | null
  minWithdrawDiamond: number | null
  maxWithdrawDiamond: number | null
  dailyWithdrawLimitDiamond: number | null
  reason: string
  createdAt: string
  updatedAt: string
}

/* ------------------------------------------------------------------ *
 * State
 * ------------------------------------------------------------------ */

let versions: EconomyConfig[] = SEED_VERSIONS.map((v) => ({ ...v }))
let feeRules: FeeRule[] = SEED_FEE_RULES.map((r) => ({ ...r }))
let overrides: MockOverride[] = []

/** Staging, all time (plan.md §2). Parts don't add up to the volume (O3). */
const REPORT_ALL_TIME = {
  totalGiftVolumeDiamonds: 33_570,
  totalHostEarningsDiamonds: 23_899,
  totalPlatformEarningsDiamonds: 7247,
  totalAgencyEarningsDiamonds: 0,
  transactionCount: 82,
}

export function currentMockEconomyConfig(): EconomyConfig {
  const current = versions[0]
  if (!current) throw new Error('commission mock has no versions')
  const { createdByAdmin: _omit, ...bare } = current
  return bare
}

/**
 * The override seed is remembered in `sessionStorage`, like the hosts seed,
 * so it survives the reload a test needs to see it. Writes made afterwards
 * still live in memory only.
 */
const OVERRIDE_SEED_FLAG = 'mock-economy-overrides'

function storage(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage
  } catch {
    return null
  }
}

function seedOverrides(): void {
  storage()?.setItem(OVERRIDE_SEED_FLAG, '1')
  fillOverrides()
}

function fillOverrides(): void {
  const now = '2026-12-01T09:00:00.000Z'
  overrides = [
    {
      id: 'ovr_mock_1',
      hostProfileId: 'prof_123',
      giftHostBps: 8000,
      payoutRateMinorPer100: 11_000,
      minWithdrawDiamond: 300,
      maxWithdrawDiamond: null,
      dailyWithdrawLimitDiamond: null,
      reason: 'Top creator VIP tier contract (80% host / 20% platform)',
      createdAt: now,
      updatedAt: now,
    },
  ]
}

function resetAll(): void {
  versions = SEED_VERSIONS.map((v) => ({ ...v }))
  feeRules = SEED_FEE_RULES.map((r) => ({ ...r }))
  overrides = []
  storage()?.removeItem(OVERRIDE_SEED_FLAG)
}

if (storage()?.getItem(OVERRIDE_SEED_FLAG) === '1') fillOverrides()

/* ------------------------------------------------------------------ *
 * Test switch
 * ------------------------------------------------------------------ */

type Route = 'publish' | 'fee-rule' | 'override-save' | 'override-delete'
let rejection: { route: Route; status: number; code: string; message: string } | null =
  null

declare global {
  var __mockEconomy:
    | {
        /** The next call to `route` fails once with this status/code/message. */
        readonly rejectNext: (
          route: Route,
          status: number,
          code: string,
          message?: string,
        ) => void
        /** Add one VIP override (Alex Rivers, 80/20); remembered for the tab, so reload to see it. */
        readonly seedOverrides: () => void
        readonly reset: () => void
      }
    | undefined
}

globalThis.__mockEconomy = {
  rejectNext: (route, status, code, message) => {
    rejection = { route, status, code, message: message ?? `Mock rejection: ${code}` }
  },
  seedOverrides,
  reset: resetAll,
}

function takeRejection(route: Route): Response | null {
  if (!rejection || rejection.route !== route) return null
  const { status, code, message } = rejection
  rejection = null
  return errorResponse(status, code as never, message)
}

/* ------------------------------------------------------------------ *
 * Helpers
 * ------------------------------------------------------------------ */

/** Reads: ADMIN and SUPER_ADMIN. Writes: SUPER_ADMIN only (guide). */
function guard(write: boolean): Response | null {
  const admin = currentMockAdmin()
  if (!admin)
    return errorResponse(
      401,
      'UNAUTHORIZED',
      'Missing or malformed Authorization token',
    )
  const allowed = write ? ['SUPER_ADMIN'] : ['ADMIN', 'SUPER_ADMIN']
  if (!allowed.includes(admin.role)) {
    return errorResponse(
      403,
      'FORBIDDEN',
      write ? 'Access Denied: Super Admin privileges required' : 'Access Denied',
    )
  }
  return null
}

async function prelude(write: boolean): Promise<Response | null> {
  return (await applyScenario()) ?? guard(write)
}

function invalid(message: string): Response {
  return errorResponse(400, 'FST_ERR_VALIDATION', message)
}

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const parsed: unknown = await request.json()
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v)

/** Measured wording for `page` / `limit` (plan.md §2). */
function readPage(url: URL): { page: number; limit: number } | Response {
  const page = Number(url.searchParams.get('page') ?? '1')
  const limit = Number(url.searchParams.get('limit') ?? '20')
  if (!Number.isInteger(page) || page < 1) {
    return invalid('querystring/page Number must be greater than or equal to 1')
  }
  if (!Number.isInteger(limit) || limit < 1) {
    return invalid('querystring/limit Number must be greater than or equal to 1')
  }
  if (limit > ECONOMY_PAGE_MAX) {
    return invalid(
      `querystring/limit Number must be less than or equal to ${ECONOMY_PAGE_MAX}`,
    )
  }
  return { page, limit }
}

function paginate<T>(rows: readonly T[], page: number, limit: number) {
  return {
    items: rows.slice((page - 1) * limit, page * limit),
    total: rows.length,
    totalPages: Math.max(1, Math.ceil(rows.length / limit)),
  }
}

function overrideRow(o: MockOverride) {
  const host = MOCK_HOSTS[o.hostProfileId]
  return {
    ...o,
    host: {
      id: o.hostProfileId,
      userId: host?.userId ?? null,
      user: {
        profile: {
          displayName: host?.displayName ?? null,
          username: host?.username ?? null,
        },
      },
    },
  }
}

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/

/* ------------------------------------------------------------------ *
 * Handlers
 * ------------------------------------------------------------------ */

export const commissionHandlers = [
  http.get(`${BASE}/rates/history`, async ({ request }) => {
    const early = await prelude(false)
    if (early) return early
    const paging = readPage(new URL(request.url))
    if (paging instanceof Response) return paging
    const rows = isEmptyScenario() ? [] : versions
    return HttpResponse.json(paginate(rows, paging.page, paging.limit))
  }),

  http.get(`${BASE}/rates/:version`, async ({ params }) => {
    const early = await prelude(false)
    if (early) return early
    const raw = String(params['version'])
    const version = Number(raw)
    if (!/^\d+$/.test(raw) || version < 1) {
      return invalid('params/version Version must be a positive integer')
    }
    const found = versions.find((v) => v.version === version)
    if (!found) {
      return errorResponse(
        404,
        'NOT_FOUND',
        `Economy configuration version ${version} not found`,
      )
    }
    return HttpResponse.json(found)
  }),

  http.post(`${BASE}/rates`, async ({ request }) => {
    const early = await prelude(true)
    if (early) return early
    const rejected = takeRejection('publish')
    if (rejected) return rejected
    const body = await readBody(request)
    if (!body) return invalid('body must be object')

    const ints = [
      'payoutRateMinorPer100',
      'giftHostBps',
      'giftPlatformBps',
      'minWithdrawDiamond',
      'maxWithdrawDiamond',
      'dailyWithdrawLimitDiamond',
      'withdrawFeeFlatMinor',
      'withdrawFeeBps',
    ] as const
    for (const key of ints) {
      const value = body[key]
      if (!isInt(value) || value < 0)
        return invalid(`body/${key} must be a non-negative integer`)
    }
    const n = (key: (typeof ints)[number]) => body[key] as number
    if (n('giftHostBps') > BPS_TOTAL || n('giftPlatformBps') > BPS_TOTAL) {
      return invalid(
        `body/giftHostBps Number must be less than or equal to ${BPS_TOTAL}`,
      )
    }
    if (n('giftHostBps') + n('giftPlatformBps') !== BPS_TOTAL) {
      return invalid('body giftHostBps + giftPlatformBps must equal 10000')
    }
    if (n('withdrawFeeBps') > FEE_BPS_MAX) {
      return invalid(
        `body/withdrawFeeBps Number must be less than or equal to ${FEE_BPS_MAX}`,
      )
    }
    if (n('minWithdrawDiamond') > n('maxWithdrawDiamond')) {
      return invalid(
        'body minWithdrawDiamond must be less than or equal to maxWithdrawDiamond',
      )
    }
    if (n('maxWithdrawDiamond') > n('dailyWithdrawLimitDiamond')) {
      return invalid(
        'body maxWithdrawDiamond must be less than or equal to dailyWithdrawLimitDiamond',
      )
    }
    const source = body['agencyCommissionSource']
    if (source !== 'PLATFORM' && source !== 'HOST') {
      return invalid(
        "body/agencyCommissionSource Invalid enum value. Expected 'PLATFORM' | 'HOST'",
      )
    }
    const reason =
      typeof body['changeReason'] === 'string' ? body['changeReason'].trim() : ''

    const now = new Date().toISOString()
    const admin = currentMockAdmin()
    const next: EconomyConfig = {
      id: `cfg_mock_${Date.now().toString(36)}`,
      version: (versions[0]?.version ?? 0) + 1,
      payoutRateMinorPer100: n('payoutRateMinorPer100'),
      giftHostBps: n('giftHostBps'),
      giftPlatformBps: n('giftPlatformBps'),
      agencyCommissionSource: source,
      minWithdrawDiamond: n('minWithdrawDiamond'),
      maxWithdrawDiamond: n('maxWithdrawDiamond'),
      dailyWithdrawLimitDiamond: n('dailyWithdrawLimitDiamond'),
      withdrawFeeFlatMinor: n('withdrawFeeFlatMinor'),
      withdrawFeeBps: n('withdrawFeeBps'),
      isActive: true,
      effectiveFrom: now,
      createdByAdminId: admin?.id ?? null,
      changeReason: reason || null,
      createdAt: now,
      createdByAdmin: admin
        ? { id: admin.id, email: null, profile: { displayName: admin.displayName } }
        : null,
    }
    versions = [next, ...versions]
    const { createdByAdmin: _omit, ...bare } = next
    return HttpResponse.json(bare, { status: 201 })
  }),

  http.get(`${BASE}/fee-rules`, async () => {
    const early = await prelude(false)
    if (early) return early
    return HttpResponse.json(isEmptyScenario() ? [] : feeRules)
  }),

  http.put(`${BASE}/fee-rules/:method`, async ({ params, request }) => {
    const early = await prelude(true)
    if (early) return early
    const method = String(params['method'])
    if (!isPayoutMethod(method)) {
      return invalid(
        "params/method Invalid enum value. Expected 'BKASH' | 'NAGAD' | 'ROCKET' | 'BANK'",
      )
    }
    const rejected = takeRejection('fee-rule')
    if (rejected) return rejected
    const body = await readBody(request)
    if (!body) return invalid('body must be object')
    const { flatMinor, bps, isActive, description } = body
    if (!isInt(flatMinor) || flatMinor < 0)
      return invalid('body/flatMinor must be a non-negative integer')
    if (!isInt(bps) || bps < 0 || bps > FEE_BPS_MAX) {
      return invalid(`body/bps Number must be between 0 and ${FEE_BPS_MAX}`)
    }
    if (typeof isActive !== 'boolean') return invalid('body/isActive Expected boolean')

    const admin = currentMockAdmin()
    const existing = feeRules.find((r) => r.method === method)
    const rule: FeeRule = {
      id: existing?.id ?? `rule_mock_${method.toLowerCase()}`,
      method,
      flatMinor,
      bps,
      isActive,
      description:
        typeof description === 'string' && description.trim()
          ? description.trim()
          : null,
      updatedAt: new Date().toISOString(),
      updatedBy: admin?.id ?? null,
    }
    feeRules = existing
      ? feeRules.map((r) => (r.method === method ? rule : r))
      : [...feeRules, rule]
    return HttpResponse.json(rule)
  }),

  http.get(`${BASE}/overrides`, async ({ request }) => {
    const early = await prelude(false)
    if (early) return early
    const paging = readPage(new URL(request.url))
    if (paging instanceof Response) return paging
    const rows = isEmptyScenario() ? [] : overrides.map(overrideRow)
    return HttpResponse.json(paginate(rows, paging.page, paging.limit))
  }),

  http.put(`${BASE}/overrides/:hostProfileId`, async ({ params, request }) => {
    const early = await prelude(true)
    if (early) return early
    const rejected = takeRejection('override-save')
    if (rejected) return rejected
    const hostProfileId = String(params['hostProfileId'])
    if (!MOCK_HOSTS[hostProfileId]) {
      return errorResponse(404, 'NOT_FOUND', 'Live host profile not found')
    }
    const body = await readBody(request)
    if (!body) return invalid('body must be object')

    const optional = [
      'giftHostBps',
      'payoutRateMinorPer100',
      'minWithdrawDiamond',
      'maxWithdrawDiamond',
      'dailyWithdrawLimitDiamond',
    ] as const
    const values: Record<(typeof optional)[number], number | null> = {
      giftHostBps: null,
      payoutRateMinorPer100: null,
      minWithdrawDiamond: null,
      maxWithdrawDiamond: null,
      dailyWithdrawLimitDiamond: null,
    }
    for (const key of optional) {
      const value = body[key]
      if (value === undefined || value === null) continue
      if (!isInt(value) || value < 0)
        return invalid(`body/${key} must be a non-negative integer`)
      values[key] = value
    }
    if (values.giftHostBps !== null && values.giftHostBps > BPS_TOTAL) {
      return invalid(
        `body/giftHostBps Number must be less than or equal to ${BPS_TOTAL}`,
      )
    }
    const reason = typeof body['reason'] === 'string' ? body['reason'].trim() : ''
    if (!reason)
      return invalid('body/reason String must contain at least 1 character(s)')

    const now = new Date().toISOString()
    const existing = overrides.find((o) => o.hostProfileId === hostProfileId)
    const row: MockOverride = {
      id: existing?.id ?? `ovr_mock_${Date.now().toString(36)}`,
      hostProfileId,
      ...values,
      reason,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    }
    overrides = existing
      ? overrides.map((o) => (o.hostProfileId === hostProfileId ? row : o))
      : [row, ...overrides]
    return HttpResponse.json(overrideRow(row))
  }),

  http.delete(`${BASE}/overrides/:hostProfileId`, async ({ params }) => {
    const early = await prelude(true)
    if (early) return early
    const rejected = takeRejection('override-delete')
    if (rejected) return rejected
    const hostProfileId = String(params['hostProfileId'])
    if (!overrides.some((o) => o.hostProfileId === hostProfileId)) {
      return errorResponse(404, 'NOT_FOUND', 'No economy override found for this host')
    }
    overrides = overrides.filter((o) => o.hostProfileId !== hostProfileId)
    return HttpResponse.json({ success: true })
  }),

  http.get(`${BASE}/reports/revenue`, async ({ request }) => {
    const early = await prelude(false)
    if (early) return early
    const url = new URL(request.url)
    const start = url.searchParams.get('startDate')
    const end = url.searchParams.get('endDate')
    const bad = [
      start !== null && !ISO.test(start)
        ? 'querystring/startDate Invalid datetime'
        : null,
      end !== null && !ISO.test(end) ? 'querystring/endDate Invalid datetime' : null,
    ].filter(Boolean)
    if (bad.length > 0) return invalid(bad.join(', '))
    if (isEmptyScenario() || (start && end && start > end)) {
      /* Measured: a reversed range is a 200 with zeros, not an error. */
      return HttpResponse.json({
        totalGiftVolumeDiamonds: 0,
        totalHostEarningsDiamonds: 0,
        totalPlatformEarningsDiamonds: 0,
        totalAgencyEarningsDiamonds: 0,
        transactionCount: 0,
      })
    }
    if (!start && !end) return HttpResponse.json(REPORT_ALL_TIME)
    /* A filtered range: the measured Nov 1 – Dec 7 slice, as an illustration. */
    return HttpResponse.json({
      totalGiftVolumeDiamonds: 29_450,
      totalHostEarningsDiamonds: 21_015,
      totalPlatformEarningsDiamonds: 7247,
      totalAgencyEarningsDiamonds: 0,
      transactionCount: 43,
    })
  }),
]
