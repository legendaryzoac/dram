/**
 * Account hub (route `#/account`, reached from the footer's "account" link).
 * Signed out it's a sign-in prompt; signed in it shows:
 *   - who's signed in + sign out, and the way in to group tastings,
 *   - corpus stats (what's on the shelf, what's finished or was only tasted
 *     elsewhere, notes, average rating),
 *   - the drinker's aggregate palate on the radar,
 *   - "tonight's picks" — what's on the shelf, ranked against that palate,
 *   - the tasting-note history, newest first.
 * Reads are public; the gate here is presentational (it's *your* page).
 */
import { useEffect, useState } from 'react'
import type { BottleDetail } from '../lib/types'
import { familyOf, isCoffee, onShelf } from '../lib/types'
import { getApi } from '../lib/api'
import { href, navigate } from '../lib/router'
import { useAuth } from './AuthContext'
import RadarChart from './RadarChart'
import { NOTE_FIELD_LABELS } from '../lib/noteFields'
import {
  averageRating,
  collectNotes,
  gearStats,
  loadCorpus,
  tasteProfile,
  topAxes,
  type HubNote,
} from '../lib/hub'
import { rankByTasteProfile, type ScoredBottle } from '../lib/recommend'
import { Notice, Row, SectionTitle, Spinner, buttonClass, ghostButtonClass } from './ui'

const RECENT_NOTES = 8
const PICKS_PER_FAMILY = 3

interface Props {
  onRequireAuth: () => void
}

export default function AccountPage({ onRequireAuth }: Props) {
  const { token, email, mode, signOut } = useAuth()
  const [details, setDetails] = useState<BottleDetail[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Load the full corpus — two public reads, see loadCorpus. Skipped while
  // signed out; re-runs on sign-in.
  useEffect(() => {
    if (!token) return
    let live = true
    loadCorpus(getApi())
      .then((d) => {
        if (live) {
          setDetails(d)
          setError(null)
        }
      })
      .catch((e) => live && setError(e.message))
    return () => {
      live = false
    }
  }, [token])

  if (!token) {
    return (
      <div className="max-w-xl">
        <h1 className="font-display text-fg text-[2.75rem] leading-[1.02] sm:text-6xl">
          Your hub
        </h1>
        <p className="text-muted mt-4 mb-8 text-[0.95rem] leading-relaxed">
          Sign in to see your tasting notes, your palate on the radar, and what
          to pour tonight.
        </p>
        <button className={buttonClass} onClick={onRequireAuth}>
          Sign in
        </button>
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex flex-col gap-4">
        <Notice>Couldn’t load your hub: {error}</Notice>
      </div>
    )
  }
  if (!details) return <Spinner label="Opening the ledger…" />

  const bottles = details.map((d) => d.bottle)
  const notes = collectNotes(details)
  const palate = tasteProfile(notes)
  const avg = averageRating(notes)

  // Tonight's picks pour from the shelf; the palate and the notes draw on
  // everything, finished bottles and bar pours included.
  const shelf = bottles.filter(onShelf)
  const cabinet = shelf.filter((b) => familyOf(b.type) === 'alcohol')
  const coffees = shelf.filter((b) => familyOf(b.type) === 'coffee')
  const finished = bottles.filter((b) => b.status === 'finished').length
  const tasted = bottles.filter((b) => b.status === 'tasted').length
  const cabinetPicks = palate
    ? rankByTasteProfile(palate, cabinet).slice(0, PICKS_PER_FAMILY)
    : []
  const coffeePicks = palate
    ? rankByTasteProfile(palate, coffees).slice(0, PICKS_PER_FAMILY)
    : []
  const gear = gearStats(notes)

  // The counts as one plain sentence rather than a row of facts.
  const counts = [
    `${cabinet.length} ${cabinet.length === 1 ? 'bottle' : 'bottles'} and ${coffees.length} ${
      coffees.length === 1 ? 'coffee' : 'coffees'
    } on the shelf`,
    finished > 0 && `${finished} finished`,
    tasted > 0 && `${tasted} tasted elsewhere`,
  ].filter(Boolean)

  return (
    <div className="flex flex-col gap-12">
      <header className="border-line flex flex-wrap items-end justify-between gap-x-8 gap-y-6 border-b pb-10">
        <div className="max-w-2xl">
          <h1 className="font-display text-fg text-[2.75rem] leading-[1.02] sm:text-6xl">
            Your hub
          </h1>
          <p className="text-muted mt-2 text-sm italic">
            {mode === 'demo' ? 'Demo mode' : email}
          </p>
          <p className="text-muted mt-5 text-[0.95rem] leading-relaxed">
            {counts.join(', ')}.{' '}
            {notes.length === 0 ? (
              'No notes written yet.'
            ) : (
              <>
                {notes.length} {notes.length === 1 ? 'note' : 'notes'} written
                {avg != null && (
                  <>
                    , averaging{' '}
                    <span className="text-warm tabular-nums">{avg.toFixed(1)}</span> out
                    of 10
                  </>
                )}
                .
              </>
            )}
          </p>
        </div>
        <div className="flex gap-3">
          {/* The only way in to group tastings from inside the app — the
              route stays out of the nav, but an installed PWA has no URL bar. */}
          <button className={buttonClass} onClick={() => navigate(href.tasting())}>
            Group tasting
          </button>
          <button className={ghostButtonClass} onClick={signOut}>
            Sign out
          </button>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-x-12 gap-y-14 lg:grid-cols-12">
        <div className="flex flex-col gap-14 lg:col-span-7">
          <section>
            <div className="border-line mb-4 border-b">
              <SectionTitle hint="averaged over every note">Your palate</SectionTitle>
            </div>
            {palate ? (
              <>
                <RadarChart flavor={palate} showValues size={300} />
                {topAxes(palate).length > 0 && (
                  <p className="text-muted mt-3 text-center text-sm italic">
                    Leans {topAxes(palate).join(' and ')}.
                  </p>
                )}
              </>
            ) : (
              <p className="text-muted text-sm">
                No notes yet. Log a tasting and your palate starts to take shape here.
              </p>
            )}
          </section>

          <section>
            <div className="border-line border-b">
              <SectionTitle
                hint={`latest ${Math.min(RECENT_NOTES, notes.length)} of ${notes.length}`}
              >
                Your tasting notes
              </SectionTitle>
            </div>
            {notes.length === 0 ? (
              <p className="text-muted pt-4 text-sm">
                Nothing logged yet. Open a bottle and write the first one.
              </p>
            ) : (
              <ul>
                {notes.slice(0, RECENT_NOTES).map((note) => (
                  <HubNoteRow key={note.id} note={note} />
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="flex flex-col gap-14 lg:col-span-5">
          <section>
            <div className="border-line border-b">
              <SectionTitle hint="ranked against your palate">Tonight’s picks</SectionTitle>
            </div>
            {!palate ? (
              <p className="text-muted pt-4 text-sm">
                Log a few notes and dram will rank your shelf against your taste.
              </p>
            ) : (
              <div className="flex flex-col gap-6 pt-4">
                <PickList label="From the cabinet" picks={cabinetPicks} />
                <PickList label="From the coffee bar" picks={coffeePicks} />
              </div>
            )}
          </section>

          <section>
            <div className="border-line border-b">
              <SectionTitle hint="from your brew notes">Your coffee gear</SectionTitle>
            </div>
            {gear.grinders.length === 0 && gear.methods.length === 0 ? (
              <p className="text-muted pt-4 text-sm">
                Add brew details (grinder, method, grind size) when you log a coffee
                note and your setup shows up here.
              </p>
            ) : (
              <div className="flex flex-col gap-6 pt-4">
                <GearList label="Grinders" items={gear.grinders} />
                <GearList label="Methods and machines" items={gear.methods} />
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}

function GearList({
  label,
  items,
}: {
  label: string
  items: Array<[string, number]>
}) {
  if (items.length === 0) return null
  return (
    <div>
      <p className="font-display text-accent text-lg">{label}</p>
      <ul>
        {items.map(([name, count]) => (
          <li
            key={name}
            className="border-line-soft flex items-baseline gap-3 border-b py-2.5 last:border-b-0"
          >
            <span className="text-fg min-w-0 truncate text-[0.95rem]">{name}</span>
            <span className="leader" aria-hidden />
            <span className="text-muted shrink-0 text-xs tabular-nums">
              {count} {count === 1 ? 'note' : 'notes'}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function HubNoteRow({ note }: { note: HubNote }) {
  const labels = NOTE_FIELD_LABELS[isCoffee(note.bottleType) ? 'coffee' : 'alcohol']
  // Lead with the palate/flavor line — it's the most telling; fall back to
  // whichever prose field has content.
  const text = note.palate || note.nose || note.finish
  const textLabel = note.palate ? labels.palate : note.nose ? labels.nose : labels.finish
  return (
    <li className="border-line-soft border-b py-4 last:border-b-0">
      <div className="flex items-baseline gap-3">
        <button
          onClick={() => navigate(href.detail(note.bottleId))}
          className="font-display text-fg hover:text-accent min-w-0 truncate text-left text-[1.15rem] transition-colors"
        >
          {note.bottleName}
        </button>
        <span className="leader" aria-hidden />
        <span className="font-display text-warm shrink-0 text-[1.15rem] tabular-nums">
          {note.rating}
        </span>
      </div>
      {text && (
        <p className="text-fg/85 mt-1 text-sm leading-relaxed">
          <span className="text-muted mr-1.5 italic">{textLabel}</span>
          {text}
        </p>
      )}
      <p className="text-muted mt-1 text-xs">{formatDate(note.createdAt)}</p>
    </li>
  )
}

function PickList({ label, picks }: { label: string; picks: ScoredBottle[] }) {
  return (
    <div>
      <p className="font-display text-accent text-lg">{label}</p>
      {picks.length === 0 ? (
        <p className="text-muted pt-2 text-sm">Nothing with notes yet.</p>
      ) : (
        <ol className="flex flex-col">
          {picks.map((p, i) => (
            <li key={p.bottle.id}>
              <Row
                rank={i + 1}
                name={p.bottle.name}
                detail={p.bottle.type}
                score={p.score}
                reason={p.reason}
                onOpen={() => navigate(href.detail(p.bottle.id))}
              />
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}
