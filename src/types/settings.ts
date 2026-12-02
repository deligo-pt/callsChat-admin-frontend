import { z } from 'zod'

import { idSchema, isoDateTime, itemsEnvelopeSchema } from './common'

/**
 * System Settings contracts.
 *
 * **VERIFIED** against `https://api.callschat.com/api/v1` on 2026-09-01 with a
 * SUPER_ADMIN token — these are measured shapes, not proposals, with two
 * exceptions marked ⚠️ below. See system_settings_plan.md §2 for the probe
 * results these were written from.
 *
 * Where the shipped doc and the live service disagreed, the live service won:
 * the version-policy records carry four keys the doc omits, and uploaded logos
 * land on `media.callschat.com` rather than the documented
 * `storage.callschat.com`.
 */

/* ------------------------------------------------------------------ *
 * Admin settings singleton — GET /admin/settings
 * ------------------------------------------------------------------ */

/**
 * Every optional field is `nullable`, because the API genuinely returns
 * `null` for an unset value rather than omitting the key. `optional()` would
 * type a cleared field as possibly-absent and every consumer would need a
 * second branch for a case that never occurs.
 */
export const systemSettingsSchema = z.object({
  id: z.literal('primary'),
  appName: z.string(),
  logoUrl: z.string().nullable(),
  supportEmail: z.string(),
  supportPhone: z.string().nullable(),
  maintenanceMode: z.boolean(),
  maintenanceMessage: z.string().nullable(),
  maintenanceStartsAt: isoDateTime.nullable(),
  maintenanceEndsAt: isoDateTime.nullable(),
  tosUrl: z.string().nullable(),
  privacyPolicyUrl: z.string().nullable(),
  maxMediaFileSizeMB: z.number(),
  allowedFileTypes: z.array(z.string()),
  defaultLanguage: z.string(),
  supportedLanguages: z.array(z.string()),
  playStoreUrl: z.string().nullable(),
  appStoreUrl: z.string().nullable(),
  paymentEnabled: z.boolean(),
  /** Free string on the wire, not an enum — `"stripe"` was accepted. */
  paymentProvider: z.string(),
  subscriptionPlansEnabled: z.boolean(),

  /* ----------------------------------------------------------------- *
   * Diamond economy — measured on the live record 2026-10-27, phase W7.
   * ----------------------------------------------------------------- */

  /**
   * ⚠️ **These two live on the same `id: "primary"` singleton as everything
   * above**, and are written by `PATCH /admin/settings/economy` — a different
   * route reaching the same record. That is why the editor is a tab in this
   * module rather than a screen in the diamonds module: two features writing
   * one record through two optimistic-update paths is the class of bug the
   * bootstrap work spent a phase removing.
   *
   * ⚠️ **Optional, unlike every field above.** They were measured present on
   * `test-api`, but the settings record predates them and nothing guarantees
   * an older deployment returns them. A required field would blank the entire
   * settings page — every tab, not just this one — on a backend that is merely
   * behind.
   */
  newUserDiamondBonus: z.number().int().nonnegative().nullable().optional(),
  minCreatorTransferLimit: z.number().int().nonnegative().nullable().optional(),

  /**
   * ⚠️ **Not `defaultHostRevenueSharePercent`.** The integration guide
   * documents it as the third economy parameter and it is **not in the
   * record** — all 25 keys were read on 2026-10-27. Revenue share is per host,
   * on `LiveHostProfile.revenueSharePercent` (plan.md O9). Nothing here may
   * invent a global default for it.
   */

  /* ----------------------------------------------------------------- *
   * Rate limiting & OTP security — measured on test-api 2026-11-25 (RL0).
   * ----------------------------------------------------------------- */

  /**
   * ⚠️ **Optional for the same reason as the economy pair**: an older backend
   * that does not return them must not blank every settings page. They are
   * written by `PATCH /admin/settings/rate-limiting`; ranges are in
   * `RATE_LIMIT_FIELDS` below.
   */
  otpCooldownSeconds: z.number().int().optional(),
  otpQuotaPerWindow: z.number().int().optional(),
  otpQuotaWindowMinutes: z.number().int().optional(),
  otpMaxAttempts: z.number().int().optional(),
  globalRateLimitMax: z.number().int().optional(),
  globalRateLimitWindowSeconds: z.number().int().optional(),
  authRateLimitMax: z.number().int().optional(),
  authRateLimitWindowSeconds: z.number().int().optional(),

  /* ----------------------------------------------------------------- *
   * Live streaming — measured on test-api 2026-12-02 (plan.md HA0).
   * ----------------------------------------------------------------- */

  /**
   * `false` is **Open Live Mode**: every user who isn't suspended or banned
   * can go live without applying, and the backend creates their host profile
   * on the first broadcast (`isAutoProvisioned: true`). Written by
   * `PATCH /admin/settings/live-stream`.
   *
   * ⚠️ Optional for the same reason as the economy pair. The guide calls ON
   * the default, but staging was OFF when measured — never assume either.
   */
  requireHostApproval: z.boolean().optional(),
  /** Whole minutes, 1–1440 ({@link LIVE_DURATION_MIN_MINUTES}). */
  minLiveDurationMinutes: z.number().int().optional(),

  updatedAt: isoDateTime,
  /** Bare admin ID with no name or email attached — see §8 O2. */
  updatedBy: idSchema.nullable(),
})

export type SystemSettings = z.infer<typeof systemSettingsSchema>

export const APP_PLATFORMS = ['ANDROID', 'IOS'] as const
export const appPlatformSchema = z.enum(APP_PLATFORMS)
export type AppPlatform = z.infer<typeof appPlatformSchema>

/**
 * The doc documents five keys. The live service returns nine — `id`,
 * `releaseNotes`, `updatedAt` and `updatedBy` are all present.
 *
 * `buildNumber` is a **string**, not a number: sending `45` is rejected with
 * `body/buildNumber Expected string, received number`.
 */
export const appVersionPolicySchema = z.object({
  id: idSchema,
  platform: appPlatformSchema,
  latestVersion: z.string(),
  buildNumber: z.string().nullable(),
  minRequiredVersion: z.string(),
  forceUpdate: z.boolean(),
  releaseNotes: z.string().nullable(),
  updatedAt: isoDateTime,
  updatedBy: idSchema.nullable(),
})

export type AppVersionPolicy = z.infer<typeof appVersionPolicySchema>

export const appVersionPoliciesSchema = z.object({
  android: appVersionPolicySchema,
  ios: appVersionPolicySchema,
})

export type AppVersionPolicies = z.infer<typeof appVersionPoliciesSchema>

export const adminSettingsResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    settings: systemSettingsSchema,
    appVersionPolicies: appVersionPoliciesSchema,
  }),
})

/**
 * The four write routes all answer with the settings singleton alongside a
 * `message` — not the bare `{ success, data }` envelope the rest of the API
 * uses. Parsing the returned record is what lets a save seed the form with the
 * server's own normalisation (lowercased file extensions, `""` coerced to
 * `null`) instead of the operator's raw input.
 */
export const settingsMutationResponseSchema = z.object({
  success: z.literal(true),
  message: z.string(),
  data: systemSettingsSchema,
})

/* ------------------------------------------------------------------ *
 * Rate limiting & OTP security — PATCH /admin/settings/rate-limiting
 * ------------------------------------------------------------------ */

export const RATE_LIMIT_KEYS = [
  'otpCooldownSeconds',
  'otpQuotaPerWindow',
  'otpQuotaWindowMinutes',
  'otpMaxAttempts',
  'globalRateLimitMax',
  'globalRateLimitWindowSeconds',
  'authRateLimitMax',
  'authRateLimitWindowSeconds',
] as const

export type RateLimitKey = (typeof RATE_LIMIT_KEYS)[number]

export interface RateLimitField {
  readonly min: number
  readonly max: number
  /** The guide's recommended value, used by "Use recommended defaults". */
  readonly default: number
}

/**
 * Server-enforced ranges, **measured** 2026-11-25: every bound below was
 * probed on both sides and matches `rate_limit.md`. Integers only — `9.5`,
 * `"9"` and `null` are all refused.
 */
export const RATE_LIMIT_FIELDS: Readonly<Record<RateLimitKey, RateLimitField>> = {
  otpCooldownSeconds: { min: 5, max: 600, default: 60 },
  otpQuotaPerWindow: { min: 1, max: 20, default: 3 },
  otpQuotaWindowMinutes: { min: 1, max: 1440, default: 15 },
  otpMaxAttempts: { min: 1, max: 10, default: 5 },
  globalRateLimitMax: { min: 10, max: 1000, default: 120 },
  globalRateLimitWindowSeconds: { min: 10, max: 3600, default: 60 },
  authRateLimitMax: { min: 3, max: 100, default: 10 },
  authRateLimitWindowSeconds: { min: 10, max: 3600, default: 60 },
}

export const rateLimitSettingsSchema = z.object({
  otpCooldownSeconds: z.number().int(),
  otpQuotaPerWindow: z.number().int(),
  otpQuotaWindowMinutes: z.number().int(),
  otpMaxAttempts: z.number().int(),
  globalRateLimitMax: z.number().int(),
  globalRateLimitWindowSeconds: z.number().int(),
  authRateLimitMax: z.number().int(),
  authRateLimitWindowSeconds: z.number().int(),
})

export type RateLimitSettings = z.infer<typeof rateLimitSettingsSchema>

/**
 * ⚠️ **Only the eight fields**, unlike the other settings PATCHes, which return
 * the whole record (plan.md O2). The caller merges them into the cached
 * record rather than replacing it.
 */
export const rateLimitMutationResponseSchema = z.object({
  success: z.literal(true),
  message: z.string(),
  data: rateLimitSettingsSchema,
})

/* ------------------------------------------------------------------ *
 * Live streaming — PATCH /admin/settings/live-stream (plan.md HA0)
 * ------------------------------------------------------------------ */

/**
 * Server bounds, **measured** 2026-12-02: `0` → "must be at least 1 minute",
 * `2.5` → "must be an integer", `100000` → "cannot exceed 1440 minutes
 * (24 hours)". `{}` or unknown-only keys → "At least one live stream setting
 * must be provided" (a 400, unlike rate limiting's 200).
 */
export const LIVE_DURATION_MIN_MINUTES = 1
export const LIVE_DURATION_MAX_MINUTES = 1440

export interface LiveStreamSettingsPatch {
  readonly requireHostApproval?: boolean
  readonly minLiveDurationMinutes?: number
}

/**
 * ⚠️ **Unverified.** A successful PATCH was never sent (plan.md O1); this is
 * guide §2.2's `{ id, minLiveDurationMinutes, requireHostApproval, updatedAt }`
 * kept deliberately loose. The caller refetches `GET /admin/settings` after a
 * save (D5) rather than trusting it, so a different reply cannot break a
 * save that the server accepted.
 */
export const liveStreamMutationResponseSchema = z.object({
  success: z.literal(true),
  message: z.string().optional(),
  data: z
    .object({
      requireHostApproval: z.boolean().optional(),
      minLiveDurationMinutes: z.number().int().optional(),
    })
    .passthrough()
    .nullable()
    .optional(),
})

export type LiveStreamSettings = Pick<
  SystemSettings,
  'requireHostApproval' | 'minLiveDurationMinutes'
>

export const logoUploadResponseSchema = z.object({
  success: z.literal(true),
  message: z.string(),
  data: z.object({ logoUrl: z.string() }),
})

/*
 * ⚠️ `GET /admin/settings/deployment` and its PATCH sibling had schemas here
 * until 2026-10-06, when the Releases section that read them was removed. The
 * routes still exist; nothing in the panel calls them.
 *
 * `appVersionPolicySchema` above stays, because `GET /admin/settings` returns
 * `appVersionPolicies` and the contract describes what the API returns — not
 * only what the panel currently renders.
 */

/* ------------------------------------------------------------------ *
 * Database backups — SUPER_ADMIN
 * ------------------------------------------------------------------ */

export const BACKUP_STATUSES = ['RUNNING', 'SUCCESS', 'FAILED'] as const
export const backupStatusSchema = z.enum(BACKUP_STATUSES)
export type BackupStatus = z.infer<typeof backupStatusSchema>

/**
 * `triggeredBy` arrives fully expanded — id, email, role, displayName,
 * avatarUrl — unlike `updatedBy` on the settings record, which is a bare ID.
 */
export const backupLogSchema = z.object({
  id: idSchema,
  fileName: z.string(),
  fileSizeBytes: z.number().nullable(),
  fileSizeFormatted: z.string().nullable(),
  storageLocation: z.string().nullable(),
  status: backupStatusSchema,
  /** Raw worker failure, e.g. `"Failed to spawn pg_dump: spawn pg_dump ENOENT"`. */
  error: z.string().nullable(),
  startedAt: isoDateTime,
  completedAt: isoDateTime.nullable(),
  triggeredBy: z
    .object({
      id: idSchema,
      email: z.string(),
      role: z.string(),
      displayName: z.string().nullable(),
      avatarUrl: z.string().nullable(),
    })
    .nullable(),
})

export type BackupLog = z.infer<typeof backupLogSchema>

/**
 * ⚠️ NOT the `{ success, data: [], pagination }` envelope the rest of the API
 * uses. This route nests the rows under `data.items` and the page info under
 * `data.meta`. `paginatedSchema` from `types/common` does not fit and must not
 * be forced onto it.
 *
 * The shape was declared inline here while this was the only route that used
 * it. `GET /admin/feedbacks` then shipped with the same envelope
 * (feedback_management_plan.md §2.1), so it moved to
 * {@link itemsEnvelopeSchema} in `types/common` — two occurrences make it a
 * pattern, and a second hand-rolled copy would have been free to drift from
 * this one.
 */
export const backupListResponseSchema = itemsEnvelopeSchema(backupLogSchema)

export type BackupList = z.infer<typeof backupListResponseSchema>['data']

export const backupTriggerResponseSchema = z.object({
  success: z.literal(true),
  message: z.string(),
  data: z.object({
    jobId: idSchema,
    status: backupStatusSchema,
    startedAt: isoDateTime,
  }),
})

export const backupDownloadResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    downloadUrl: z.string(),
    fileName: z.string(),
    expiresInSeconds: z.number().int().positive(),
  }),
})

/* ------------------------------------------------------------------ *
 * SMS gateway — SUPER_ADMIN
 * ------------------------------------------------------------------ */

export const SMS_PROVIDERS = ['BULKGATE', 'TWILIO', 'DISABLED'] as const
export const smsProviderSchema = z.enum(SMS_PROVIDERS)
export type SmsProvider = z.infer<typeof smsProviderSchema>

export const smsSettingsSchema = z.object({
  id: z.literal('primary'),
  provider: smsProviderSchema,
  isEnabled: z.boolean(),
  bulkgate: z.object({
    appId: z.string().nullable(),
    /** Masked, e.g. `"••••••••••••FNKl"`. Never round-tripped — see §3.9. */
    appTokenMasked: z.string().nullable(),
    senderId: z.string().nullable(),
    senderValue: z.string().nullable(),
    isConfigured: z.boolean(),
  }),
  twilio: z.object({
    accountSid: z.string().nullable(),
    authTokenMasked: z.string().nullable(),
    fromNumber: z.string().nullable(),
    isConfigured: z.boolean(),
  }),
  diagnostics: z.object({
    lastTestStatus: z.enum(['SUCCESS', 'FAILED']).nullable(),
    lastTestMessage: z.string().nullable(),
    lastTestedAt: isoDateTime.nullable(),
  }),
  updatedAt: isoDateTime,
  updatedBy: idSchema.nullable(),
})

export type SmsSettings = z.infer<typeof smsSettingsSchema>

export const smsSettingsResponseSchema = z.object({
  success: z.literal(true),
  data: smsSettingsSchema,
})

/**
 * ⚠️ `PATCH /admin/settings/sms` has **never been called** — the backend owner
 * reported it as not ready and it was deliberately skipped during contract
 * testing. This response shape is taken from the doc alone, which makes it a
 * proposal under plan.md §3.10, not a verified contract. Expect drift and
 * confirm it in Phase S7.
 */
export const smsMutationResponseSchema = z.object({
  success: z.literal(true),
  message: z.string(),
  data: smsSettingsSchema,
})

export const smsTestResponseSchema = z.object({
  success: z.literal(true),
  message: z.string(),
  data: z.object({
    provider: smsProviderSchema,
    recipient: z.string(),
    status: z.enum(['SUCCESS', 'FAILED']),
    deliveredAt: isoDateTime,
  }),
})

/* ------------------------------------------------------------------ *
 * Public app config — GET /system/config (unauthenticated)
 * ------------------------------------------------------------------ */

/**
 * A genuinely different shape from the admin record, not a subset: the four
 * maintenance columns collapse into a nested object, and the three payment
 * flags into `platform.paymentPlaceholder`. Two types, deliberately — the
 * whole value of reading this endpoint back is seeing what the mobile client
 * actually receives, which a reshaped admin object would not show.
 */
export const publicConfigSchema = z.object({
  success: z.literal(true),
  data: z.object({
    general: z.object({
      appName: z.string(),
      logoUrl: z.string().nullable(),
      supportEmail: z.string().nullable(),
      supportPhone: z.string().nullable(),
      tosUrl: z.string().nullable(),
      privacyPolicyUrl: z.string().nullable(),
      maintenance: z.object({
        isActive: z.boolean(),
        message: z.string().nullable(),
        startsAt: isoDateTime.nullable(),
        endsAt: isoDateTime.nullable(),
      }),
    }),
    chat: z.object({
      maxMediaFileSizeMB: z.number(),
      allowedFileTypes: z.array(z.string()),
    }),
    platform: z.object({
      defaultLanguage: z.string(),
      supportedLanguages: z.array(z.string()),
      playStoreUrl: z.string().nullable(),
      appStoreUrl: z.string().nullable(),
      paymentPlaceholder: z.object({
        paymentEnabled: z.boolean(),
        paymentProvider: z.string(),
        subscriptionPlansEnabled: z.boolean(),
      }),
    }),
    /** Measured 2026-12-02. Optional: added after the rest of this shape. */
    liveStream: z
      .object({
        minLiveDurationMinutes: z.number().int(),
        requireHostApproval: z.boolean(),
      })
      .optional(),
    appVersionPolicy: z.object({
      android: z.object({
        latestVersion: z.string(),
        buildNumber: z.string().nullable(),
        minRequiredVersion: z.string(),
        forceUpdate: z.boolean(),
        releaseNotes: z.string().nullable(),
      }),
      ios: z.object({
        latestVersion: z.string(),
        buildNumber: z.string().nullable(),
        minRequiredVersion: z.string(),
        forceUpdate: z.boolean(),
        releaseNotes: z.string().nullable(),
      }),
    }),
  }),
})

export type PublicConfig = z.infer<typeof publicConfigSchema>['data']

/* ------------------------------------------------------------------ *
 * Documented bounds — stated in the UI, not discovered by rejection
 * ------------------------------------------------------------------ */

/** `body/maxMediaFileSizeMB Minimum media file size is 1MB` / `Maximum … is 100MB`. */
export const MEDIA_SIZE_MIN_MB = 1
export const MEDIA_SIZE_MAX_MB = 100

/** `body/supportedLanguages/N String must contain at least 2 character(s)`. */
export const LANGUAGE_CODE_MIN_LENGTH = 2

/** Doc §3.3. The server checks the declared MIME only, so the UI checks harder. */
export const LOGO_ACCEPTED_TYPES = [
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'image/svg+xml',
  'image/x-icon',
  'image/vnd.microsoft.icon',
  'image/bmp',
  'image/avif',
] as const

export const LOGO_MAX_BYTES = 5 * 1024 * 1024

/** One manual backup per 10 minutes, enforced in Redis and answered as a 400. */
export const BACKUP_RATE_LIMIT_MINUTES = 10

/** Pre-signed download URLs are valid for 5 minutes. */
export const BACKUP_DOWNLOAD_TTL_SECONDS = 300
