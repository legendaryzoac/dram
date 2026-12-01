/**
 * App header. dram is used mostly as a phone app, so the top bar is the
 * wordmark on the left and the three sections on the right as plain words,
 * the current one underlined in brass. Each link is a ≥44px tap target. An
 * optional status line (demo data vs live) shows on wider screens. The
 * SiteFooter keeps the external links.
 */
import { href, type NavTab } from '../lib/router'

export default function SiteNav({
  badge,
  active,
}: {
  badge?: string
  /** Which tab to highlight; undefined on detail/form/account routes. */
  active?: NavTab
}) {
  return (
    <nav className="bg-site/90 border-line fixed inset-x-0 top-0 z-50 border-b backdrop-blur-md">
      <div className="mx-auto flex h-[64px] w-full max-w-6xl items-center justify-between gap-x-4 px-5 sm:px-8">
        <a
          href="#/"
          className="font-display text-fg hover:text-accent -mb-1 text-[1.75rem] leading-none italic transition-colors"
        >
          dram
        </a>

        <div className="flex items-center gap-5">
          {badge && (
            <span className="text-muted hidden text-xs whitespace-nowrap italic md:inline">
              {badge}
            </span>
          )}
          <div className="flex items-stretch gap-4 sm:gap-6">
            <TabLink to={href.list('alcohol')} current={active === 'alcohol'}>
              Cabinet
            </TabLink>
            <TabLink to={href.list('coffee')} current={active === 'coffee'}>
              Coffee
            </TabLink>
            <TabLink to={href.pair()} current={active === 'pair'}>
              Pairing
            </TabLink>
          </div>
        </div>
      </div>
    </nav>
  )
}

function TabLink({
  to,
  current,
  children,
}: {
  to: string
  current: boolean
  children: React.ReactNode
}) {
  return (
    <a
      href={to}
      aria-current={current ? 'page' : undefined}
      className="group flex min-h-[44px] items-center text-sm whitespace-nowrap"
    >
      <span
        className={`border-b pb-0.5 transition-colors ${
          current
            ? 'border-accent text-fg'
            : 'text-muted group-hover:text-fg border-transparent'
        }`}
      >
        {children}
      </span>
    </a>
  )
}
