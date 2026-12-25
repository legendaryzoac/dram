/**
 * Bottle list — one component, two tabs: the cabinet (route `#/`, alcohol) and
 * the coffee bar (route `#/coffee`). Laid out like a bar's spirits list:
 * grouped under a heading per type (per roast for coffee), each bottle a
 * name with a dotted leader to its average rating, and one line of
 * particulars beneath (producer, grape, region, strength), with
 * client-side search plus type/roast, region, status, and notes (with /
 * without) filters. The list opens on what's on the shelf; finished bottles
 * and ones tasted elsewhere are a status filter away. The "Add" action is
 * auth-gated; signed-out visitors get a prompt to sign in or enter demo mode.
 */
import { useEffect, useMemo, useState } from 'react'
import type { BeverageFamily, Bottle, BottleStatus } from '../lib/types'
import {
  BOTTLE_STATUSES,
  BOTTLE_TYPES,
  STATUS_LABELS,
  canonicalType,
  familyOf,
  isCoffee,
} from '../lib/types'
import { getApi } from '../lib/api'
import { capitalize } from '../lib/recommend'
import { href, navigate } from '../lib/router'
import { setPendingPhoto } from '../lib/photo'
import { useAuth } from './AuthContext'
import ScanButton from './ScanButton'
import { Notice, Spinner, buttonClass, ghostButtonClass, inputClass } from './ui'

interface Props {
  family: BeverageFamily
  onRequireAuth: () => void
}

/** Family-specific copy so the coffee tab doesn't read like a liquor shelf. */
const COPY: Record<
  BeverageFamily,
  {
    title: string
    noun: (n: number) => string
    add: string
    loading: string
    spinner: string
    empty: string
    /** Nothing on the shelf, but there is something under another status. */
    shelfEmpty: string
    /** The "no filter" option of the notes select. */
    all: string
  }
> = {
  alcohol: {
    title: 'The cabinet',
    noun: (n) => (n === 1 ? 'bottle' : 'bottles'),
    add: 'Add a bottle',
    loading: 'Loading bottles…',
    spinner: 'Pouring the list…',
    empty: 'No bottles match those filters.',
    shelfEmpty:
      'Nothing on the shelf right now. Finished bottles and ones tasted elsewhere are under the status filter.',
    all: 'All bottles',
  },
  coffee: {
    title: 'The coffee bar',
    noun: (n) => (n === 1 ? 'coffee' : 'coffees'),
    add: 'Add a coffee',
    loading: 'Loading coffees…',
    spinner: 'Grinding the list…',
    empty: 'No coffees match those filters.',
    shelfEmpty:
      'Nothing on the shelf right now. Finished bags and coffees tasted elsewhere are under the status filter.',
    all: 'All coffees',
  },
}

/** Whether a bottle has tasting notes yet — the filter that separates what
 *  you've written up from what's still waiting on the shelf. */
type NotesFilter = 'all' | 'with' | 'without'

/** Which shelf to show. The cabinet by default: what's finished, and what
 *  was only tasted elsewhere, is logged but not on hand. */
type StatusFilter = BottleStatus | 'all'

export default function BottleList({ family, onRequireAuth }: Props) {
  const { token, canScan } = useAuth()
  const [all, setAll] = useState<Bottle[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [type, setType] = useState('all')
  const [region, setRegion] = useState('all')
  const [status, setStatus] = useState<StatusFilter>('cabinet')
  const [notes, setNotes] = useState<NotesFilter>('all')
  const [filtersOpen, setFiltersOpen] = useState(false)

  /** The photo is taken here; the scan screen reads it. */
  function scan(photo: Blob) {
    setPendingPhoto(photo)
    navigate(href.scan())
  }

  useEffect(() => {
    let live = true
    getApi()
      .listBottles()
      .then((b) => live && setAll(b))
      .catch((e) => live && setError(e.message))
    return () => {
      live = false
    }
  }, [])

  const bottles = useMemo(
    () => (all ? all.filter((b) => familyOf(b.type) === family) : null),
    [all, family],
  )

  // Coffee is a single type, so its first filter slices by roast instead.
  const coffeeTab = family === 'coffee'
  const types = useMemo(
    () =>
      ['all', ...distinct(bottles, (b) => (coffeeTab ? (b.roast ?? '') : b.type))],
    [bottles, coffeeTab],
  )
  const regions = useMemo(
    () => ['all', ...distinct(bottles, (b) => b.region)],
    [bottles],
  )

  // The status scope first: the header counts against it, and the other
  // filters narrow within it.
  const scoped = useMemo(
    () => (bottles ?? []).filter((b) => status === 'all' || b.status === status),
    [bottles, status],
  )
  const offShelf = useMemo(() => {
    const count = { finished: 0, tasted: 0 }
    for (const b of bottles ?? []) if (b.status !== 'cabinet') count[b.status] += 1
    return count
  }, [bottles])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return scoped.filter((b) => {
      const facet = coffeeTab ? (b.roast ?? '') : b.type
      if (type !== 'all' && facet !== type) return false
      if (region !== 'all' && b.region !== region) return false
      if (notes === 'with' && b.noteCount === 0) return false
      if (notes === 'without' && b.noteCount > 0) return false
      if (!q) return true
      return (
        b.name.toLowerCase().includes(q) ||
        b.producer.toLowerCase().includes(q) ||
        b.region.toLowerCase().includes(q)
      )
    })
  }, [scoped, query, type, region, notes, coffeeTab])

  function addBottle() {
    if (token) navigate(href.add(family))
    else onRequireAuth()
  }

  const copy = COPY[family]
  // Filters narrowed away from the defaults, counted on the phone's button so
  // a closed panel never hides that the list is filtered.
  const activeFilters = [type !== 'all', region !== 'all', status !== 'cabinet', notes !== 'all'].filter(Boolean).length

  // "18 bottles on the shelf, 1 finished, 1 tasted elsewhere.", or how far
  // the other filters narrowed it, or the standing hint.
  const countLine = `${scoped.length} ${copy.noun(scoped.length)} ${
    status === 'all' ? 'logged' : STATUS_LABELS[status]
  }`
  const offShelfSegments = [
    offShelf.finished > 0 && `${offShelf.finished} finished`,
    offShelf.tasted > 0 && `${offShelf.tasted} tasted elsewhere`,
  ].filter((s): s is string => Boolean(s))
  const tail =
    filtered.length !== scoped.length
      ? [`showing ${filtered.length}`]
      : status === 'cabinet' && offShelfSegments.length > 0
        ? offShelfSegments
        : []
  const sections = useMemo(() => groupForList(filtered, coffeeTab), [filtered, coffeeTab])

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-5">
        <div>
          <h1 className="font-display text-fg text-[2.75rem] leading-[1.02] sm:text-6xl">
            {copy.title}
          </h1>
          {/* Segments never break inside themselves: a narrow screen moves a
              whole "1 tasted elsewhere" to the next line, never half of it. */}
          <p className="text-muted mt-3 flex flex-wrap text-[0.95rem]">
            {bottles
              ? [countLine, ...tail].map((segment, i, all) => (
                  <span key={segment} className="whitespace-nowrap">
                    {i === 0 ? capitalize(segment) : segment}
                    {i < all.length - 1 ? ',\u00a0' : '.'}
                  </span>
                ))
              : copy.loading}
          </p>
        </div>
        <div className="flex gap-3">
          {canScan && <ScanButton onPhoto={scan}>Scan</ScanButton>}
          <button className={buttonClass} onClick={addBottle}>
            {copy.add}
          </button>
        </div>
      </header>

      {/* Phones: search and a Filter button that opens type | region and
          status | notes beneath, so the list starts on the first screen.
          From 640px: all five in one row, wrapping while they don't fit. */}
      <div className="border-line grid grid-cols-[1fr_auto] gap-3 border-y py-4 sm:flex sm:flex-row sm:flex-wrap">
        <input
          className={`${inputClass} sm:max-w-xs`}
          placeholder={
            coffeeTab
              ? 'Search name, roaster, origin…'
              : 'Search name, producer, region…'
          }
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button
          type="button"
          onClick={() => setFiltersOpen((o) => !o)}
          aria-expanded={filtersOpen}
          aria-controls="list-filters"
          className={`${ghostButtonClass} flex items-center gap-2 px-4 sm:hidden ${
            filtersOpen || activeFilters > 0 ? 'border-accent/60 text-accent' : ''
          }`}
        >
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden>
            <path d="M1.5 3.5h11M3.5 7h7M5.5 10.5h3" strokeLinecap="round" />
          </svg>
          {activeFilters > 0 ? `Filter (${activeFilters})` : 'Filter'}
        </button>
        <div
          id="list-filters"
          className={`${filtersOpen ? 'grid' : 'hidden'} col-span-2 grid-cols-2 gap-3 sm:contents`}
        >
        <select
          className={`${inputClass} sm:w-40`}
          value={type}
          onChange={(e) => setType(e.target.value)}
          aria-label={coffeeTab ? 'Filter by roast' : 'Filter by type'}
        >
          {types.map((t) => (
            <option key={t} value={t}>
              {t === 'all' ? (coffeeTab ? 'All roasts' : 'All types') : capitalize(t)}
            </option>
          ))}
        </select>
        <select
          className={`${inputClass} sm:w-44`}
          value={region}
          onChange={(e) => setRegion(e.target.value)}
          aria-label={coffeeTab ? 'Filter by origin' : 'Filter by region'}
        >
          {regions.map((r) => (
            <option key={r} value={r}>
              {r === 'all' ? (coffeeTab ? 'All origins' : 'All regions') : r}
            </option>
          ))}
        </select>
        <select
          className={`${inputClass} sm:w-44`}
          value={status}
          onChange={(e) => setStatus(e.target.value as StatusFilter)}
          aria-label="Filter by status"
        >
          {BOTTLE_STATUSES.map((s) => (
            <option key={s} value={s}>
              {capitalize(STATUS_LABELS[s])}
            </option>
          ))}
          <option value="all">Any status</option>
        </select>
        <select
          className={`${inputClass} sm:w-40`}
          value={notes}
          onChange={(e) => setNotes(e.target.value as NotesFilter)}
          aria-label="Filter by notes"
        >
          <option value="all">{copy.all}</option>
          <option value="with">With notes</option>
          <option value="without">No notes yet</option>
        </select>
        </div>
      </div>

      {error && <Notice>Couldn’t load the list: {error}</Notice>}
      {!bottles && !error && <Spinner label={copy.spinner} />}

      {bottles && filtered.length === 0 && (
        <p className="text-muted py-6 text-[0.95rem] italic">
          {bottles.length === 0
            ? coffeeTab
              ? 'No coffees logged yet. Add your first bag to start the list.'
              : 'No bottles logged yet. Add your first one to start the list.'
            : scoped.length === 0 && status === 'cabinet'
              ? copy.shelfEmpty
              : copy.empty}
        </p>
      )}

      {/* The list proper: one column on a phone, two from 1024px, each type
          kept whole in its column like a printed menu. */}
      <div className="gap-x-16 lg:columns-2">
        {sections.map((section) => (
          <section key={section.title} className="mb-10 break-inside-avoid">
            <h2 className="border-line text-accent font-display mb-1 flex items-baseline justify-between border-b pb-2 text-2xl">
              {section.title}
              <span className="text-muted font-body text-xs tabular-nums">
                {section.bottles.length}
              </span>
            </h2>
            <ul>
              {section.bottles.map((b) => (
                <li key={b.id} className="border-line-soft border-b last:border-b-0">
                  <ListRow bottle={b} showStatus={status === 'all'} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  )
}

/** One bottle as a line on the list: name, a dotted leader, the rating; the
 *  particulars beneath in the body face, producer in italic. */
function ListRow({ bottle: b, showStatus }: { bottle: Bottle; showStatus: boolean }) {
  const rated = b.noteCount > 0 && b.avgRating != null
  const particulars = [
    b.grape,
    b.vintage,
    showStatus && b.status !== 'cabinet' ? STATUS_LABELS[b.status] : null,
    b.region,
    isCoffee(b.type) ? b.roast && `${b.roast} roast` : `${b.abv}%`,
  ].filter(Boolean)
  return (
    <button
      onClick={() => navigate(href.detail(b.id))}
      className="group block w-full py-3.5 text-left"
    >
      <span className="flex items-baseline gap-3">
        <span className="font-display text-fg group-hover:text-accent min-w-0 truncate text-[1.2rem] transition-colors">
          {b.name}
        </span>
        <span className="leader" aria-hidden />
        {rated ? (
          <span className="flex shrink-0 items-baseline gap-2">
            <span className="text-muted text-xs tabular-nums">
              {b.noteCount} {b.noteCount === 1 ? 'note' : 'notes'}
            </span>
            <span className="font-display text-warm text-[1.2rem] tabular-nums">
              {b.avgRating!.toFixed(1)}
            </span>
          </span>
        ) : (
          <span className="text-muted shrink-0 text-xs italic">Not yet tasted</span>
        )}
      </span>
      <span className="text-muted mt-0.5 block truncate text-sm">
        <span className="italic">{b.producer}</span>
        {particulars.length > 0 && <span>, {particulars.join(', ')}</span>}
      </span>
    </button>
  )
}

/** Group the filtered list for display: by type in the order the add form
 *  lists them (unknown types after, alphabetically), or by roast for coffee.
 *  Within a group the highest rated come first, then alphabetically; bottles
 *  not yet tasted follow, alphabetically. */
function groupForList(
  bottles: Bottle[],
  coffeeTab: boolean,
): { title: string; bottles: Bottle[] }[] {
  const groups = new Map<string, Bottle[]>()
  for (const b of bottles) {
    const key = coffeeTab
      ? b.roast
        ? `${capitalize(b.roast)} roast`
        : 'Coffee'
      : canonicalType(b.type)
    groups.set(key, [...(groups.get(key) ?? []), b])
  }
  const order = (key: string) => {
    const i = (BOTTLE_TYPES as readonly string[]).indexOf(key)
    return i === -1 ? Number.MAX_SAFE_INTEGER : i
  }
  return [...groups.entries()]
    .sort(([a], [b]) => order(a) - order(b) || a.localeCompare(b))
    .map(([key, list]) => ({
      title: coffeeTab ? key : titleCase(key),
      bottles: [...list].sort(
        (x, y) =>
          (y.noteCount > 0 ? (y.avgRating ?? -1) : -1) -
            (x.noteCount > 0 ? (x.avgRating ?? -1) : -1) ||
          x.name.localeCompare(y.name),
      ),
    }))
}

function titleCase(s: string): string {
  return s.replace(/(^|\s)\S/g, (c) => c.toUpperCase())
}

function distinct(
  bottles: Bottle[] | null,
  pick: (b: Bottle) => string,
): string[] {
  if (!bottles) return []
  return [...new Set(bottles.map(pick).filter((v) => v !== ''))].sort((a, b) =>
    a.localeCompare(b),
  )
}
