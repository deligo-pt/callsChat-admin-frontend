import { ShieldCheck } from 'lucide-react'
import { Outlet } from 'react-router'

/**
 * Full-screen split layout for unauthenticated routes:
 * left half showcases the CallsChat 3D isometric illustration edge-to-edge,
 * right half has the brand mark at top-left, security badge at top-right,
 * subtle animated wave overlay in the background, and the form centred.
 */
export function AuthLayout() {
  return (
    <div className="grid h-full w-full overflow-y-auto bg-background text-foreground lg:grid-cols-2">
      {/* Left full-height visual panel */}
      <div className="relative hidden h-full flex-col justify-end overflow-hidden bg-primary-700 lg:flex">
        <img
          src="/login-hero.jpg"
          alt=""
          aria-hidden="true"
          className="absolute inset-0 size-full object-cover"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-primary-900/95 via-primary-700/55 to-transparent"
        />

        <div className="relative z-10 space-y-2 p-10 text-white xl:p-14">
          <p className="text-overline tracking-widest text-white/80 uppercase">
            One console for all operations
          </p>
          <h2 className="text-h1 leading-tight font-bold text-white">
            Visibility, Safety,
            <br />
            Real-Time Control
          </h2>
          <p className="max-w-md text-body text-white/85">
            CallsChat&apos;s unified moderation, live streams, and wallet operations
            network.
          </p>
        </div>
      </div>

      {/* Right full-height sign-in panel with subtle animated wave overlay */}
      <div className="relative flex h-full flex-col justify-between overflow-hidden px-6 pt-6 pb-8 sm:px-12 lg:px-14 lg:pt-8 lg:pb-10">
        {/* Background wave & glow overlay */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
        >
          <div className="absolute -top-24 -right-24 size-80 rounded-full bg-primary/[0.04] blur-3xl" />
          <div className="absolute -bottom-24 -left-24 size-80 rounded-full bg-accent/[0.06] blur-3xl" />

          <svg
            viewBox="0 0 1440 320"
            preserveAspectRatio="none"
            className="absolute bottom-0 left-[-6%] h-56 w-[112%] auth-wave-slow text-primary/[0.055]"
          >
            <path
              fill="currentColor"
              d="M0,192L60,181.3C120,171,240,149,360,160C480,171,600,213,720,218.7C840,224,960,192,1080,170.7C1200,149,1320,139,1380,133.3L1440,128L1440,320L0,320Z"
            />
          </svg>

          <svg
            viewBox="0 0 1440 320"
            preserveAspectRatio="none"
            className="absolute bottom-0 left-[-6%] h-44 w-[112%] auth-wave-fast text-primary/[0.04]"
          >
            <path
              fill="currentColor"
              d="M0,256L80,240C160,224,320,192,480,197.3C640,203,800,245,960,250.7C1120,256,1280,224,1360,208L1440,192L1440,320L0,320Z"
            />
          </svg>
        </div>

        <div className="relative z-10 flex w-full items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl bg-primary/10">
              <img
                src="/logo-mark.png"
                alt=""
                aria-hidden="true"
                width={26}
                height={26}
                className="size-6.5 object-contain"
              />
            </div>
            <div>
              <p className="text-h4 leading-tight font-bold tracking-tight text-foreground">
                CallsChat
              </p>
              <p className="text-caption text-foreground-muted">Dashboard Log In</p>
            </div>
          </div>

          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-surface-muted/60 px-3 py-1 text-caption font-medium text-foreground-muted">
            <ShieldCheck className="size-3.5 text-primary" aria-hidden="true" />
            Internal Operations Console
          </span>
        </div>

        <div className="relative z-10 mx-auto my-auto w-full max-w-md space-y-6 py-6">
          <div className="space-y-2">
            <h1 className="text-3xl leading-tight font-bold tracking-tight text-foreground sm:text-4xl">
              Welcome back to <span className="text-primary">CallsChat</span>
            </h1>
            <p className="text-body text-foreground-muted">
              Manage users, live streams, verifications, and platform operations from
              one secure workspace.
            </p>
          </div>

          <Outlet />
        </div>

        <p className="relative z-10 mx-auto w-full max-w-md text-center text-caption text-foreground-muted">
          Authorised personnel only. All activity is recorded.
        </p>
      </div>
    </div>
  )
}
