/**
 * Bottle detail (route `#/bottles/:id`) — serves both families. Lays out:
 *   - a title block: a "finished" / "tasted elsewhere" line when it isn't on
 *     the shelf, the name, producer and grape, the average rating as the one
 *     large figure, and a short table of particulars (type, style, region,
 *     strength, price; roast and process for coffee), with
 *   - the D3 radar of its averaged flavor profile beside it,
 *   - the "like this" recommendations panel (with cross-family picks),
 *   - the tasting-notes list (coffee wears aroma / flavor / aftertaste, shows
 *     brew metadata, and each of your notes can be edited in place), and
 *   - the auth-gated log-a-note form (inline, with live radar preview).
 */
import { useEffect, useMemo, useState } from 'react'
import type { BottleDetail as BottleDetailData, TastingNote } from '../lib/types'
import {
  EMPTY_FLAVOR,
  FLAVOR_AXES,
  STATUS_LABELS,
  familyOf,
  isCoffee,
} from '../lib/types'
import { getApi } from '../lib/api'
import { href, navigate } from '../lib/router'
import { useAuth } from './AuthContext'
import { NOTE_FIELD_LABELS } from '../lib/noteFields'
import RadarChart from './RadarChart'
import RecommendationsPanel from './RecommendationsPanel'
import NoteForm, { type BrewSuggestions } from './NoteForm'
import {
  Notice,
  SectionTitle,
  Spinner,
  buttonClass,
  ghostButtonClass,
} from './ui'

/** Select-or-type starters for the brew method field, merged with whatever
 *  gear this bottle's notes already mention. */
const METHOD_PRESETS = [
  'V60 pour over',
  'Espresso',
  'AeroPress',
  'French press',
  'Chemex',
  'Moka pot',
  'Cold brew',
]

interface Props {
  id: string
  /** Open with the note form showing (signed in only). */
  logNote?: boolean
  onRequireAuth: () => void
}

export default function BottleDetail({ id, logNote, onRequireAuth }: Props) {
  const { token } = useAuth()
  const [data, setData] = useState<BottleDetailData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [logging, setLogging] = useState(Boolean(logNote && token))
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null)
  // Bumped after a note saves to force the bottle + recommendations to refetch.
  const [reloadKey, setReloadKey] = useState(0)

  // Liveness-guarded like the other screens: a slow response for a previous
  // fetch must not clobber the one currently shown. No reset-in-effect: the
  // component is keyed by id, and a reloadKey refetch keeps the current data
  // on screen until the fresh copy lands.
  useEffect(() => {
    let live = true
    getApi()
      .getBottle(id)
      .then((d) => {
        if (live) {
          setData(d)
          setError(null)
        }
      })
      .catch((e) => live && setError(e.message))
    return () => {
      live = false
    }
  }, [id, reloadKey])

  const brewSuggestions: BrewSuggestions = useMemo(() => {
    const notes = data?.notes ?? []
    const grinders = distinct(notes.map((n) => n.brew?.grinder))
    const methods = distinct([
      ...notes.map((n) => n.brew?.method),
      ...METHOD_PRESETS,
    ])
    return { grinders, methods }
  }, [data])

  function startLogging() {
    if (token) {
      setEditingNoteId(null)
      setLogging(true)
    } else {
      onRequireAuth()
    }
  }

  function startEditing(noteId: string) {
    if (token) {
      setLogging(false)
      setEditingNoteId(noteId)
    } else {
      onRequireAuth()
    }
  }

  function onNoteSaved() {
    setLogging(false)
    setEditingNoteId(null)
    setReloadKey((k) => k + 1)
  }

  if (error) {
    return (
      <div className="flex flex-col gap-4">
        <BackLink />
        <Notice>Couldn’t load this bottle: {error}</Notice>
      </div>
    )
  }
  if (!data) return <Spinner label="Uncorking…" />

  const { bottle, notes } = data
  // Merge over EMPTY_FLAVOR: an API build that predates the 8-axis expansion
  // serves profiles missing the newer keys, which would NaN the radar.
  const profile = { ...EMPTY_FLAVOR, ...(bottle.flavorProfile ?? {}) }
  const hasProfile = bottle.flavorProfile != null
  const coffee = isCoffee(bottle.type)
  const noteLabels = NOTE_FIELD_LABELS[coffee ? 'coffee' : 'alcohol']

  return (
    <div className="flex flex-col gap-6">
      <BackLink family={familyOf(bottle.type)} />

      {/* Title block, set like a label: name, producer and grape, the
          rating as the one large figure, then the particulars as a short
          ruled table. The radar sits beside it on desktop, under it on a
          phone, so the bottle's character reads before anything else. */}
      <header className="border-line grid grid-cols-1 gap-x-12 gap-y-10 border-b pb-10 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-7">
          {bottle.status !== 'cabinet' && (
            <p className="text-warm mb-3 text-sm italic first-letter:uppercase">
              {STATUS_LABELS[bottle.status]}
            </p>
          )}
          <h1 className="font-display text-fg text-[2.75rem] leading-[1.02] sm:text-6xl">
            {bottle.name}
          </h1>
          <p className="text-muted mt-3 text-lg italic">
            {bottle.producer}
            {bottle.grape && <span className="text-warm not-italic">, {bottle.grape}</span>}
          </p>

          <div className="mt-8 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
            {bottle.noteCount > 0 && bottle.avgRating != null ? (
              <p className="flex items-baseline gap-3">
                <span className="font-display text-warm text-6xl leading-none tabular-nums">
                  {bottle.avgRating.toFixed(1)}
                </span>
                <span className="text-muted text-sm leading-snug">
                  out of 10
                  <br />
                  from {bottle.noteCount} {bottle.noteCount === 1 ? 'note' : 'notes'}
                </span>
              </p>
            ) : (
              <p className="text-muted text-lg italic">Not yet tasted</p>
            )}
            {token && (
              <button
                className={`${ghostButtonClass} px-4 py-2 text-xs`}
                onClick={() => navigate(href.edit(bottle.id))}
              >
                {coffee ? 'Edit coffee' : 'Edit bottle'}
              </button>
            )}
          </div>

          <dl className="border-line mt-8 border-t text-sm">
            {particulars(bottle, coffee).map(([label, value]) => (
              <div key={label} className="border-line-soft flex gap-4 border-b py-2.5">
                <dt className="text-muted w-24 shrink-0">{label}</dt>
                <dd className="text-fg min-w-0">{value}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="lg:col-span-5">
          <p className="font-display text-fg mb-1 text-xl">Flavor profile</p>
          <p className="text-muted mb-4 text-xs italic">
            Averaged across every note, on the {FLAVOR_AXES.length} axes all bottles share.
          </p>
          {hasProfile ? (
            <RadarChart flavor={profile} showValues size={300} />
          ) : (
            <p className="text-muted text-sm">
              No flavor profile yet. Log a tasting note to draw it.
            </p>
          )}
        </div>
      </header>

      {/* two columns on desktop: notes | recommendations */}
      <div className="grid grid-cols-1 gap-x-12 gap-y-10 lg:grid-cols-12">
        <div className="flex flex-col gap-6 lg:col-span-7">
          <section>
            <div className="flex items-center justify-between">
              <SectionTitle>Tasting notes</SectionTitle>
              {!logging && (
                <button
                  className={`${buttonClass} px-4 py-2 text-sm`}
                  onClick={startLogging}
                >
                  Log a note
                </button>
              )}
            </div>

            {logging && (
              <div className="border-line border-b pt-4 pb-10">
                <NoteForm
                  bottleId={bottle.id}
                  bottleType={bottle.type}
                  brewSuggestions={brewSuggestions}
                  onSaved={onNoteSaved}
                  onCancel={() => setLogging(false)}
                />
              </div>
            )}

            {notes.length === 0 && !logging && (
              <p className="text-muted text-sm">
                No notes yet. Be the first to taste it.
              </p>
            )}

            <ul className="border-line border-t">
              {notes.map((note) => (
                <li key={note.id} className="border-line-soft border-b py-5">
                  {editingNoteId === note.id ? (
                    <NoteForm
                      bottleId={bottle.id}
                      bottleType={bottle.type}
                      editNote={note}
                      brewSuggestions={brewSuggestions}
                      onSaved={onNoteSaved}
                      onCancel={() => setEditingNoteId(null)}
                    />
                  ) : (
                    <NoteView
                      note={note}
                      coffee={coffee}
                      labels={noteLabels}
                      // A guest's note (group tasting) is theirs as written.
                      canEdit={Boolean(token) && !note.taster}
                      onEdit={() => startEditing(note.id)}
                    />
                  )}
                </li>
              ))}
            </ul>
          </section>
        </div>

        <div className="lg:col-span-5">
          <RecommendationsPanel
            key={reloadKey}
            bottleId={bottle.id}
            bottleType={bottle.type}
          />
        </div>
      </div>
    </div>
  )
}

function NoteView({
  note,
  coffee,
  labels,
  canEdit,
  onEdit,
}: {
  note: TastingNote
  coffee: boolean
  labels: (typeof NOTE_FIELD_LABELS)['alcohol' | 'coffee']
  canEdit: boolean
  onEdit: () => void
}) {
  const brewLine = coffee && note.brew ? formatBrew(note.brew) : null
  return (
    <>
      <div className="mb-2 flex items-center justify-between gap-3">
        <span className="flex items-baseline gap-2">
          <span className="font-display text-warm text-xl tabular-nums">
            {note.rating}
            <span className="text-muted font-body text-xs"> / 10</span>
          </span>
          {note.taster && (
            <span className="text-muted text-xs">
              {note.taster}, at a group tasting
            </span>
          )}
          {note.updatedAt && (
            <span className="text-muted text-xs italic opacity-80">
              edited
            </span>
          )}
        </span>
        <span className="flex items-center gap-3">
          <span className="text-muted text-xs">
            {formatDate(note.createdAt)}
          </span>
          {canEdit && (
            <button
              onClick={onEdit}
              className="text-muted hover:text-accent text-xs transition-colors"
            >
              Edit
            </button>
          )}
        </span>
      </div>
      <dl className="flex flex-col gap-2 text-[0.95rem] leading-relaxed">
        <NoteLine label={labels.nose} value={note.nose} />
        <NoteLine label={labels.palate} value={note.palate} />
        <NoteLine label={labels.finish} value={note.finish} />
      </dl>
      {brewLine && (
        <p className="text-accent-dim mt-2 text-xs">{brewLine}</p>
      )}
    </>
  )
}

/** The title block's table: what it is, where from, how strong, what it
 *  cost. Empty fields are left out rather than shown as dashes. */
function particulars(
  bottle: BottleDetailData['bottle'],
  coffee: boolean,
): [string, string][] {
  const rows: [string, string | number | null | undefined | false][] = [
    ['Type', capitalizeFirst(bottle.type)],
    ['Style', !coffee && bottle.style],
    [coffee ? 'Origin' : 'Region', bottle.region],
    ['Vintage', !coffee && bottle.vintage],
    ['Strength', !coffee && `${bottle.abv}% ABV`],
    ['Roast', coffee && bottle.roast && capitalizeFirst(bottle.roast)],
    ['Process', coffee && bottle.process],
    ['Price', bottle.price != null && `$${bottle.price}`],
  ]
  return rows.flatMap(([label, value]) => (value ? [[label, String(value)]] : []))
}

function capitalizeFirst(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/** "Fellow Ode Gen 2, V60 pour over, grind 4.33, 1:15, 3:02" */
function formatBrew(brew: NonNullable<TastingNote['brew']>): string | null {
  const parts = [
    brew.grinder,
    brew.method,
    brew.grindSize ? `grind ${brew.grindSize}` : undefined,
    brew.ratio,
    brew.time,
  ].filter(Boolean)
  return parts.length > 0 ? parts.join(', ') : null
}

function NoteLine({ label, value }: { label: string; value: string }) {
  if (!value) return null
  return (
    <div className="flex gap-3">
      <dt className="text-muted w-20 shrink-0 pt-px text-sm italic">
        {label}
      </dt>
      <dd className="text-fg/90">{value}</dd>
    </div>
  )
}

function BackLink({ family = 'alcohol' as const }: { family?: 'alcohol' | 'coffee' }) {
  return (
    <button
      onClick={() => navigate(href.list(family))}
      className="text-muted hover:text-accent w-fit text-sm"
    >
      {family === 'coffee' ? '← The coffee bar' : '← The cabinet'}
    </button>
  )
}

function distinct(values: Array<string | undefined>): string[] {
  return [...new Set(values.filter((v): v is string => Boolean(v)))]
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}
