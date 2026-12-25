import { execSync } from 'node:child_process'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, URL } from 'node:url'

import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'

import { envSchema, formatEnvIssues } from './src/env.schema.ts'

const OUT_DIR = 'dist'

/**
 * Fails the build when the environment is misconfigured.
 *
 * Without this a deployment with missing variables builds green and white-screens
 * in the browser, because `src/env.ts` only runs at runtime. On Vercel the values
 * come from project settings via `process.env`, which `loadEnv` also reads.
 */
function envGuard(env: Record<string, string>): Plugin {
  return {
    name: 'callschat:env-guard',
    apply: 'build',
    buildStart() {
      const result = envSchema.safeParse(env)
      if (!result.success) {
        this.error(
          `Invalid environment configuration.\n${formatEnvIssues(result.error)}\n\n` +
            'Set these in the Vercel project settings (or .env for a local build).',
        )
      }
    },
  }
}

/** Removes the MSW service worker from the output of a real-backend build. */
function stripMockWorker(): Plugin {
  return {
    name: 'callschat:strip-mock-worker',
    apply: 'build',
    closeBundle() {
      const worker = join(OUT_DIR, 'mockServiceWorker.js')
      if (existsSync(worker)) rmSync(worker)
    },
  }
}

function getAppVersion(): string {
  const pkg = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as {
    version?: string
  }
  return pkg.version ?? '0.0.0'
}

function getAppCommit(): string {
  const vercelSha = process.env['VERCEL_GIT_COMMIT_SHA']
  if (vercelSha) return vercelSha.slice(0, 7)

  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim()
  } catch {
    return ''
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const useMocks = env['VITE_USE_MOCKS'] === 'true'

  return {
    define: {
      __APP_VERSION__: JSON.stringify(getAppVersion()),
      __APP_COMMIT__: JSON.stringify(getAppCommit()),
    },
    plugins: [
      react(),
      tailwindcss(),
      envGuard(env),
      ...(useMocks ? [] : [stripMockWorker()]),
    ],
    /*
     * App Releases' APK reader is imported lazily, so the dev server would
     * otherwise discover it on first use and reload the page mid-upload-form
     * to pre-bundle it (seen in AR2). Listing it bundles it up front.
     */
    optimizeDeps: {
      include: ['app-info-parser/dist/app-info-parser.min.js'],
    },
    resolve: {
      alias: [
        /*
         * Order matters: the specific entry must precede the '@' catch-all.
         * Swapping in the stub is what actually drops MSW from the bundle —
         * a dynamic import behind a false constant is still emitted as a chunk.
         */
        ...(useMocks
          ? []
          : [
              {
                find: '@/mocks/browser',
                replacement: fileURLToPath(
                  new URL('./src/mocks/browser.disabled.ts', import.meta.url),
                ),
              },
            ]),
        { find: '@', replacement: fileURLToPath(new URL('./src', import.meta.url)) },
        {
          find: '@tests',
          replacement: fileURLToPath(new URL('./tests', import.meta.url)),
        },
      ],
    },
    server: {
      port: 5173,
      strictPort: false,
    },
    build: {
      outDir: OUT_DIR,
      sourcemap: false,
      chunkSizeWarningLimit: 700,
    },
  }
})
