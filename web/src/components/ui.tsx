/**
 * Shared UI primitives, styled with the family design tokens (panel/line/
 * accent/muted). Reused across every screen so buttons, inputs, and cards
 * stay consistent. The component language is a printed spirits list: Bodoni
 * names, one quiet line of facts in the body face, hairlines not shadows, one
 * emphasis per element, and square-ish corners throughout.
 */
import { Fragment, type ReactNode } from 'react'

/** Field chrome without a width — compose with `w-full` (inputClass) or
 *  leave it content-sized for inline selects. */
export const fieldClass =
  'rounded-lg border border-line bg-panel/70 px-3 py-2.5 text-sm ' +
  'text-fg placeholder-muted/80 outline-none transition-colors focus:border-accent'

export const inputClass = `w-full ${fieldClass}`

export const labelClass = 'text-[0.8rem] font-medium text-muted'

/** The one display-sized field on a page (what you're having, a bottle's
 *  name): Bodoni on a single rule, like a line written on a menu card. */
export const displayInputClass =
  'font-display text-fg placeholder-muted/50 w-full border-0 border-b border-line ' +
  'bg-transparent px-0 pb-3 text-3xl outline-none transition-colors ' +
  'focus:border-accent focus-visible:outline-none sm:text-4xl'

/** A borderless control that sits in a ruled row (see `Particular`); the
 *  row draws the rule and lights it on focus, so the control draws no
 *  outline of its own. Width is the caller's: `w-full`, or a figure's. */
export const bareFieldClass =
  'min-w-0 bg-transparent py-2.5 text-[0.95rem] text-fg ' +
  'placeholder-muted/60 outline-none focus-visible:outline-none ' +
  '[&::-webkit-calendar-picker-indicator]:opacity-40'

/**
 * One ruled row of a form's particulars: the label in the left column, the
 * control borderless beside it, the rule turning brass while it has focus.
 * The same shape as the particulars table on a bottle's page, so the form
 * reads like the page it fills in.
 */
export function Particular({
  label,
  hint,
  children,
}: {
  label: string
  hint?: ReactNode
  children: ReactNode
}) {
  return (
    <label className="border-line-soft focus-within:border-accent grid grid-cols-[6.5rem_1fr] items-start gap-x-4 border-b transition-colors sm:grid-cols-[8rem_1fr]">
      {/* Top-aligned with the control's first line, so a label stays put
          beside a note that runs to several lines. */}
      <span className="text-muted pt-3 text-sm leading-5">
        {label}
        {hint && <span className="block text-xs italic opacity-80">{hint}</span>}
      </span>
      <span className="min-w-0">{children}</span>
    </label>
  )
}

export const buttonClass =
  'rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold tracking-[0.01em] text-site ' +
  'transition-colors hover:bg-fg disabled:opacity-50 ' +
  'disabled:cursor-not-allowed'

export const ghostButtonClass =
  'rounded-lg border border-line px-5 py-2.5 text-sm font-medium ' +
  'text-fg transition-colors hover:border-accent hover:text-accent'

/** The destructive step of a confirm, in the danger palette — shown only
 *  beside a way out, never as the first thing offered. */
export const dangerButtonClass =
  'rounded-lg border border-red-500/40 bg-red-500/10 px-5 py-2.5 text-sm font-medium ' +
  'text-red-300 transition-colors hover:bg-red-500/20 disabled:opacity-50 ' +
  'disabled:cursor-not-allowed'

export function Panel({
  children,
  className = '',
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <section
      className={`border-line bg-panel/50 rounded-xl border p-5 sm:p-6 ${className}`}
    >
      {children}
    </section>
  )
}

export function SectionTitle({
  children,
  hint,
}: {
  children: ReactNode
  hint?: string
}) {
  // Title and hint each stay on one line. When the two won't share a line
  // the hint drops under the title whole, as a subtitle, rather than either
  // of them breaking in the middle.
  return (
    <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h2 className="font-display text-fg text-xl whitespace-nowrap">{children}</h2>
      {hint && <span className="text-muted max-w-full truncate text-xs italic">{hint}</span>}
    </div>
  )
}

/** A labelled form field: a quiet sentence-case label over the control. */
export function Field({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className={labelClass}>{label}</span>
      {children}
    </label>
  )
}

/** One fact on a Meta line; `lead` paints it accent, `warm` oxblood. Falsy
 *  entries are skipped so callers can pass optional fields inline. */
export type MetaItem = string | { text: string; tone: 'lead' | 'warm' }

/**
 * One line of comma-separated facts in muted, with at most one item
 * emphasised: `Scotch, Islay, 43%`, the way a list prints a bottle's
 * particulars under its name. Used on cards, the detail header and the hub.
 */
export function Meta({
  items,
  className = '',
}: {
  items: ReadonlyArray<MetaItem | false | null | undefined | ''>
  className?: string
}) {
  const shown = items.filter((i): i is MetaItem => Boolean(i))
  if (shown.length === 0) return null
  // One line, always. When there is more than the width can hold it ends in
  // an ellipsis rather than wrapping, so callers put what matters first and
  // split what doesn't belong together into a second, deliberate line.
  return (
    <span
      className={`text-muted block max-w-full min-w-0 truncate text-[0.8rem] tabular-nums ${className}`}
    >
      {shown.map((item, i) => {
        const text = typeof item === 'string' ? item : item.text
        const tone = typeof item === 'string' ? undefined : item.tone
        return (
          <span
            key={`${i}-${text}`}
            className={
              tone === 'lead' ? 'text-accent' : tone === 'warm' ? 'text-warm' : undefined
            }
          >
            {i > 0 && <span className="text-muted">, </span>}
            {i === 0 ? capitalizeFirst(text) : text}
          </span>
        )
      })}
    </span>
  )
}

function capitalizeFirst(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/**
 * A ranked result, the same everywhere a list is scored: recommendations,
 * cross-family picks, pairing picks and the hub's picks. Rank, a one-line
 * name (it truncates rather than wraps), an optional mono detail (the type)
 * and match score at the end of a dotted leader, and a one-line reason.
 */
export function Row({
  rank,
  name,
  detail,
  score,
  reason,
  onOpen,
}: {
  rank: number
  name: string
  detail?: string
  /** 0..1; omit when the list is ranked by rating alone. */
  score?: number
  reason: string
  onOpen: () => void
}) {
  const pct = score == null ? null : Math.round(score * 100)
  return (
    <button
      onClick={onOpen}
      className="border-line-soft group w-full border-b py-3.5 text-left last:border-b-0"
    >
      <div className="flex items-baseline gap-3">
        <span className="text-muted w-5 shrink-0 text-xs tabular-nums">{rank}.</span>
        <span className="font-display text-fg group-hover:text-accent min-w-0 truncate text-[1.05rem] transition-colors">
          {name}
        </span>
        <span className="leader" aria-hidden />
        {(detail || pct != null) && (
          <span className="text-muted shrink-0 text-right text-xs tabular-nums">
            {/* On a phone the type gives way so the name has the room. */}
            {detail && (
              <span className="hidden sm:inline">
                {capitalizeFirst(detail)}
                {pct != null ? ', ' : ''}
              </span>
            )}
            {pct != null && <span className="text-accent">{pct}%</span>}
          </span>
        )}
      </div>
      <p className="text-muted mt-1 ml-8 text-sm leading-relaxed">{reason}</p>
    </button>
  )
}

/**
 * Joined segmented control — the same shape as the nav's section switcher,
 * as a radio group of buttons for forms (food | cigar, mild | medium | full).
 * Each segment is a ≥44px tap target.
 */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T
  onChange: (next: T) => void
  options: ReadonlyArray<{ value: T; label: string }>
  /** Accessible name for the group. */
  label: string
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="border-line flex w-fit max-w-full items-stretch overflow-hidden rounded-lg border"
    >
      {options.map((o, i) => (
        <Fragment key={o.value}>
          {i > 0 && <span className="bg-line w-px shrink-0" aria-hidden />}
          <button
            type="button"
            role="radio"
            aria-checked={o.value === value}
            onClick={() => onChange(o.value)}
            className={`min-h-[44px] px-4 text-sm whitespace-nowrap transition-colors ${
              o.value === value
                ? 'bg-accent/12 text-accent'
                : 'text-muted hover:text-fg'
            }`}
          >
            {o.label}
          </button>
        </Fragment>
      ))}
    </div>
  )
}

/** The rating figure, or "no notes yet". Never shrinks or wraps: beside a
 *  long name it is the name that truncates, so every card's right edge
 *  reads the same. */
export function RatingBadge({ value }: { value: number | null }) {
  if (value == null) {
    return (
      <span className="text-muted shrink-0 text-xs whitespace-nowrap italic">
        Not yet tasted
      </span>
    )
  }
  return (
    <span className="text-warm inline-flex shrink-0 items-baseline gap-1 whitespace-nowrap">
      <span className="font-display text-xl tabular-nums">{value.toFixed(1)}</span>
      <span className="text-muted text-xs">/ 10</span>
    </span>
  )
}

export function Spinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="text-muted flex items-center gap-3 py-10 text-sm italic">
      <span className="border-accent inline-block h-3.5 w-3.5 animate-spin rounded-full border border-t-transparent" />
      {label}
    </div>
  )
}

/** A sentence the app needs you to read: `danger` for a failure with its
 *  message, `soft` for a fallback the app handled on its own. */
export function Notice({
  tone = 'danger',
  children,
}: {
  tone?: 'danger' | 'soft'
  children: ReactNode
}) {
  if (tone === 'soft') {
    return (
      <div className="border-warm/30 bg-warm/5 text-warm/90 rounded-lg border px-3 py-2 text-xs">
        {children}
      </div>
    )
  }
  return (
    <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300">
      {children}
    </div>
  )
}
