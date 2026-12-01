/**
 * Add / edit a bottle or coffee (auth-gated, routes `#/add`, `#/add/coffee`,
 * and `#/bottles/:id/edit`). Name / producer / region / type / ABV / price,
 * plus per-category fields: grape (wine), style (spirits — and the free-text
 * description for `other`), roast + process (coffee). The type dropdown is
 * driven by TYPE_GROUPS in lib/types. On add it posts a new bottle; on edit
 * it PUTs a partial update. Redirects to the bottle's detail page. Editing
 * also offers a delete behind a confirm that names the bottle and how many
 * notes go with it; the API removes those too, and the form returns to the
 * list.
 */
import { useEffect, useState } from 'react'
import type {
  BeverageFamily,
  Bottle,
  BottleStatus,
  NewBottleInput,
} from '../lib/types'
import {
  BOTTLE_TYPES,
  ROAST_LEVELS,
  TYPE_GROUPS,
  familyOf,
  isCoffee,
  isSpirit,
  isWine,
  normalizeRoast,
} from '../lib/types'
import { getApi } from '../lib/api'
import { href, navigate } from '../lib/router'
import { useAuth } from './AuthContext'
import { capitalize } from '../lib/recommend'
import {
  Notice,
  Particular,
  Segmented,
  Spinner,
  bareFieldClass,
  buttonClass,
  dangerButtonClass,
  displayInputClass,
  ghostButtonClass,
  labelClass,
} from './ui'

interface Props {
  /** Present when editing; absent when adding. */
  editId?: string
  /** Which tab launched the add form; picks the default type. */
  initialFamily?: BeverageFamily
}

/** The status pill. Short labels so all three fit one pill on a phone; the
 *  line under it says what the chosen one means. */
const STATUS_OPTIONS = [
  { value: 'cabinet', label: 'On the shelf' },
  { value: 'finished', label: 'Finished' },
  { value: 'tasted', label: 'Tasted elsewhere' },
] as const satisfies ReadonlyArray<{ value: BottleStatus; label: string }>

function statusHelp(status: BottleStatus, coffee: boolean): string {
  switch (status) {
    case 'cabinet':
      return coffee
        ? 'In the coffee bar, ready to brew.'
        : 'In the cabinet, ready to pour.'
    case 'finished':
      return coffee
        ? 'Used up. Its notes stay; it won’t be picked again.'
        : 'Drunk and gone. Its notes stay; it won’t be poured again.'
    case 'tasted':
      return coffee
        ? 'Tried somewhere else, never bought. Its notes stay; it won’t be picked.'
        : 'Tried somewhere else, never owned. Its notes stay; it won’t be poured.'
  }
}

export default function BottleForm({ editId, initialFamily }: Props) {
  const { token } = useAuth()
  const editing = Boolean(editId)

  const [name, setName] = useState('')
  const [producer, setProducer] = useState('')
  const [region, setRegion] = useState('')
  const [type, setType] = useState<string>(
    initialFamily === 'coffee' ? 'coffee' : 'scotch',
  )
  const [grape, setGrape] = useState('')
  const [style, setStyle] = useState('')
  const [roast, setRoast] = useState('')
  const [process, setProcess] = useState('')
  const [abv, setAbv] = useState('43')
  const [price, setPrice] = useState('')
  const [status, setStatus] = useState<BottleStatus>('cabinet')
  const [loading, setLoading] = useState(editing)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Delete (edit only): how many notes the confirm should warn about, and
  // whether the confirm is open / in flight.
  const [noteCount, setNoteCount] = useState(0)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)

  function hydrate(b: Bottle) {
    setName(b.name)
    setProducer(b.producer)
    setRegion(b.region)
    setType(b.type)
    setGrape(b.grape ?? '')
    setStyle(b.style ?? '')
    setRoast(b.roast === undefined ? '' : normalizeRoast(b.roast))
    setProcess(b.process ?? '')
    setAbv(String(b.abv))
    setPrice(b.price == null ? '' : String(b.price))
    setStatus(b.status)
  }

  // Prefill when editing.
  useEffect(() => {
    if (!editId) return
    let live = true
    getApi()
      .getBottle(editId)
      .then(({ bottle }) => {
        if (!live) return
        hydrate(bottle)
        setNoteCount(bottle.noteCount)
        setLoading(false)
      })
      .catch((e) => {
        if (live) {
          setError(e.message)
          setLoading(false)
        }
      })
    return () => {
      live = false
    }
  }, [editId])

  const coffee = isCoffee(type)

  /** Per-type fields: send the trimmed value when this type uses the field,
   *  null otherwise so an edit that switches type clears stale values. */
  const perType = (applies: boolean, value: string): string | null =>
    applies && value.trim() !== '' ? value.trim() : null

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!token) return
    setBusy(true)
    setError(null)
    const input: NewBottleInput = {
      name: name.trim(),
      producer: producer.trim(),
      region: region.trim(),
      type,
      // Coffee has no meaningful ABV; store an honest 0.
      abv: coffee ? 0 : Number(abv),
      price: price.trim() === '' ? null : Number(price),
      status,
      grape: perType(isWine(type), grape),
      style: perType(isSpirit(type), style),
      roast: perType(coffee, roast),
      process: perType(coffee, process),
    }
    try {
      const api = getApi()
      const saved = editId
        ? await api.updateBottle(editId, input, token)
        : await api.createBottle(input, token)
      navigate(href.detail(saved.id))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save bottle')
      setBusy(false)
    }
  }

  /** Delete the bottle and its notes, then return to its family's list. */
  async function remove() {
    if (!token || !editId) return
    setDeleting(true)
    setError(null)
    try {
      await getApi().deleteBottle(editId, token)
      navigate(href.list(familyOf(type)))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete bottle')
      setDeleting(false)
    }
  }

  if (loading) return <Spinner label="Loading bottle…" />

  const backHref = editId ? href.detail(editId) : href.list(familyOf(type))
  const thing = coffee ? 'coffee' : 'bottle'

  return (
    <div className="mx-auto w-full max-w-2xl">
      <button
        onClick={() => navigate(backHref)}
        className="text-muted hover:text-accent mb-8 text-sm transition-colors"
      >
        ← Back
      </button>
      <h1 className="font-display text-fg mb-8 text-[2.75rem] leading-[1.02] sm:text-6xl">
        {editing
          ? coffee
            ? 'Edit coffee'
            : 'Edit bottle'
          : coffee
            ? 'Add a coffee'
            : 'Add a bottle'}
      </h1>

      {/* Laid out like the page it fills in: status, then the name on one
          large line with the producer in italic beneath, then the
          particulars as a ruled table. */}
      <form onSubmit={submit} className="flex flex-col gap-10">
        {/* First, because it frames the entry: a bottle you own, one you
            finished, or one you tried at a bar and want to remember. */}
        <div className="flex flex-col gap-2">
          <Segmented
            label="Status"
            value={status}
            onChange={setStatus}
            options={STATUS_OPTIONS}
          />
          <p className="text-muted text-sm italic">{statusHelp(status, coffee)}</p>
        </div>

        <div className="flex flex-col gap-5">
          <label className="flex flex-col gap-2">
            <span className={labelClass}>Name</span>
            <input
              className={displayInputClass}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={coffee ? 'Ethiopia Yirgacheffe' : 'Lagavulin 16'}
              required
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className={labelClass}>{coffee ? 'Roaster' : 'Producer'}</span>
            <input
              className="border-line placeholder-muted/50 focus:border-accent text-fg w-full border-0 border-b bg-transparent px-0 py-2 text-lg italic outline-none transition-colors focus-visible:outline-none"
              value={producer}
              onChange={(e) => setProducer(e.target.value)}
              placeholder={coffee ? 'Counter Culture Coffee' : 'Lagavulin'}
              required
            />
          </label>
        </div>

        <div className="border-line border-t">
          <Particular label="Type">
            <select
              className={`${bareFieldClass} w-full`}
              value={type}
              onChange={(e) => {
                const next = e.target.value
                // Leaving coffee re-exposes the ABV field; don't leave the
                // coffee sentinel 0 (or blank) sitting in it.
                if (
                  isCoffee(type) &&
                  !isCoffee(next) &&
                  (abv.trim() === '' || Number(abv) === 0)
                ) {
                  setAbv('43')
                }
                setType(next)
              }}
            >
              {TYPE_GROUPS.map((g) => (
                <optgroup key={g.id} label={g.label}>
                  {g.types.map((t) => (
                    <option key={t} value={t}>
                      {capitalize(t)}
                    </option>
                  ))}
                </optgroup>
              ))}
              {/* A stored type outside the canon (an older or API-written
                  entry) stays selectable rather than silently vanishing. */}
              {!(BOTTLE_TYPES as readonly string[]).includes(type) && (
                <optgroup label="As stored">
                  <option value={type}>{type}</option>
                </optgroup>
              )}
            </select>
          </Particular>
          {isWine(type) && (
            <Particular label="Grape">
              <input
                className={`${bareFieldClass} w-full`}
                value={grape}
                onChange={(e) => setGrape(e.target.value)}
                placeholder="Cabernet Sauvignon"
              />
            </Particular>
          )}
          {isSpirit(type) && (
            <Particular
              label={type === 'other' ? 'What is it?' : 'Style'}
              hint={type === 'other' ? undefined : 'optional'}
            >
              <input
                className={`${bareFieldClass} w-full`}
                value={style}
                onChange={(e) => setStyle(e.target.value)}
                placeholder={
                  type === 'other'
                    ? 'Sake, cider, baijiu, aquavit…'
                    : 'Single malt, cask strength, reposado…'
                }
              />
            </Particular>
          )}
          <Particular label={coffee ? 'Origin' : 'Region'}>
            <input
              className={`${bareFieldClass} w-full`}
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              placeholder={coffee ? 'Yirgacheffe, Ethiopia' : 'Islay'}
              required
            />
          </Particular>
          {coffee && (
            <>
              <Particular label="Roast" hint="optional">
                <select
                  className={`${bareFieldClass} w-full`}
                  value={roast}
                  onChange={(e) => setRoast(e.target.value)}
                >
                  <option value="">Not set</option>
                  {ROAST_LEVELS.map((r) => (
                    <option key={r} value={r}>
                      {capitalize(r)}
                    </option>
                  ))}
                  {/* A stored roast outside the canon (older free-form entry)
                      stays selectable rather than silently vanishing. */}
                  {roast !== '' && !ROAST_LEVELS.includes(roast as never) && (
                    <option value={roast}>{roast}</option>
                  )}
                </select>
              </Particular>
              <Particular label="Process" hint="optional">
                <input
                  className={`${bareFieldClass} w-full`}
                  value={process}
                  onChange={(e) => setProcess(e.target.value)}
                  placeholder="Washed, natural, honey…"
                />
              </Particular>
            </>
          )}
          {!coffee && (
            <Particular label="Strength">
              <span className="flex items-baseline gap-1.5">
                <input
                  className={`${bareFieldClass} w-14 tabular-nums`}
                  type="number"
                  min={0}
                  max={90}
                  step="0.1"
                  value={abv}
                  onChange={(e) => setAbv(e.target.value)}
                  aria-label="ABV percent"
                  required
                />
                <span className="text-muted text-sm">% ABV</span>
              </span>
            </Particular>
          )}
          <Particular label="Price" hint="optional">
            <span className="flex items-baseline gap-1">
              <span className="text-muted text-sm">$</span>
              <input
                className={`${bareFieldClass} w-24 tabular-nums`}
                type="number"
                min={0}
                step="1"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                aria-label="Price in dollars"
              />
            </span>
          </Particular>
        </div>

        {error && <Notice>{error}</Notice>}

        <div className="flex gap-3">
          <button className={buttonClass} disabled={busy}>
            {busy
              ? 'Saving…'
              : editing
                ? 'Save changes'
                : coffee
                  ? 'Add coffee'
                  : 'Add bottle'}
          </button>
          <button
            type="button"
            className={ghostButtonClass}
            onClick={() => navigate(backHref)}
            disabled={busy}
          >
            Cancel
          </button>
        </div>
      </form>

      {editing && (
          <div className="border-line mt-12 border-t pt-6">
            {confirmDelete ? (
              <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-4">
                <p className="text-sm text-red-300">
                  Delete {name.trim() || `this ${thing}`}?{' '}
                  {noteCount > 0 &&
                    `Its ${noteCount} ${noteCount === 1 ? 'note goes' : 'notes go'} with it. `}
                  This can’t be undone.
                </p>
                {status === 'cabinet' && (
                  <p className="text-muted mt-2 text-xs">
                    Finished it? Set its status to finished instead and the notes
                    stay.
                  </p>
                )}
                <div className="mt-3 flex gap-3">
                  <button
                    type="button"
                    className={dangerButtonClass}
                    onClick={remove}
                    disabled={deleting}
                  >
                    {deleting ? 'Deleting…' : `Delete ${thing}`}
                  </button>
                  <button
                    type="button"
                    className={ghostButtonClass}
                    onClick={() => setConfirmDelete(false)}
                    disabled={deleting}
                  >
                    Keep it
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                disabled={busy}
                className="text-muted text-xs transition-colors hover:text-red-300 disabled:opacity-50"
              >
                Delete this {thing}
              </button>
            )}
          </div>
        )}
    </div>
  )
}
