/**
 * Pairing (route `#/pair`) — its own section beside the cabinet and the coffee
 * bar. "I'm having the steak, what should I order?" and "I'm lighting a cigar,
 * what should I pour?" Two layers:
 *
 *   1. Structured, instant, offline (lib/pairing): the dish or cigar resolves
 *      to a target flavor profile + type affinities; what's on the shelf is
 *      ranked against it, and menu-ordering tips are anchored to bottles you
 *      love — finished ones and bar pours included, since you'd order those.
 *   2. Narrated (POST /pairings → Haiku) over the real cabinet. Requested only
 *      when you submit a pairing — never on load, never while typing, and not
 *      again when the "read as" category is adjusted afterwards. Needs a
 *      signed-in session (it is a model call with free-text input) and fails
 *      soft to layer 1.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Bottle, CigarStrength, PairingRequest } from '../lib/types'
import { PAIRING_LIMITS, familyOf, onShelf } from '../lib/types'
import { getApi } from '../lib/api'
import { capitalize } from '../lib/recommend'
import {
  CIGAR_BRANDS,
  FOOD_OCCASIONS,
  UNKNOWN_OCCASION,
  WRAPPERS,
  cigarLabel,
  cigarOccasion,
  foodOccasion,
  lookupCigarBrand,
  matchFood,
  orderTips,
  rankPairings,
  resolveCigar,
  type Occasion,
  type ResolvedCigar,
  type Wrapper,
} from '../lib/pairing'
import { href, navigate } from '../lib/router'
import { useAuth } from './AuthContext'
import Narration, { NarrationQuote, type NarrationLink } from './Narration'
import {
  Field,
  Notice,
  Row,
  SectionTitle,
  Segmented,
  Spinner,
  buttonClass,
  fieldClass,
  inputClass,
  labelClass,
} from './ui'

type Kind = 'food' | 'cigar'

/** A submitted pairing, frozen at submit time so later edits to the form
 *  don't shift the results underneath you. */
type Submitted =
  | { kind: 'food'; text: string; matchedId: string | null }
  | { kind: 'cigar'; cigar: ResolvedCigar }

type NarrationState =
  | { status: 'idle' }
  | { status: 'signed-out' }
  | { status: 'loading' }
  | { status: 'done'; text: string }
  | { status: 'unavailable' }

const KIND_OPTIONS = [
  { value: 'food', label: 'Food' },
  { value: 'cigar', label: 'A cigar' },
] as const satisfies ReadonlyArray<{ value: Kind; label: string }>

const STRENGTH_OPTIONS = [
  { value: '', label: 'Not sure' },
  { value: 'mild', label: 'Mild' },
  { value: 'medium', label: 'Medium' },
  { value: 'full', label: 'Full' },
] as const satisfies ReadonlyArray<{ value: CigarStrength | ''; label: string }>

const BRAND_NAMES = [...new Set(CIGAR_BRANDS.map((b) => b.name))].sort((a, b) =>
  a.localeCompare(b),
)

interface Props {
  onRequireAuth: () => void
}

export default function PairingPage({ onRequireAuth }: Props) {
  const { token } = useAuth()
  const [all, setAll] = useState<Bottle[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [kind, setKind] = useState<Kind>('food')
  const [text, setText] = useState('')
  const [brand, setBrand] = useState('')
  const [line, setLine] = useState('')
  const [strength, setStrength] = useState<CigarStrength | ''>('')
  const [wrapper, setWrapper] = useState<Wrapper | ''>('')

  const [submitted, setSubmitted] = useState<Submitted | null>(null)
  /** Food only: a "read as" category chosen after the fact. */
  const [override, setOverride] = useState<string | null>(null)
  const [narration, setNarration] = useState<NarrationState>({ status: 'idle' })
  // Serial for in-flight narration requests, so a slow answer to an earlier
  // pairing can't land on top of a newer one.
  const narrationSeq = useRef(0)

  useEffect(() => {
    let live = true
    getApi()
      .listBottles()
      .then((b) => live && setAll(b))
      .catch((e) => live && setLoadError(e.message))
    return () => {
      live = false
    }
  }, [])

  const cabinet = useMemo(
    () => (all ?? []).filter((b) => familyOf(b.type) === 'alcohol'),
    [all],
  )
  // What can be poured tonight (rankPairings applies the same rule). Menu
  // tips and the narration's links keep the whole cabinet.
  const shelf = useMemo(() => cabinet.filter(onShelf), [cabinet])
  // Loaded or failed: either way the form can go — menu tips need no
  // cabinet, and the narration reasons over the server's copy.
  const cabinetSettled = all !== null || loadError !== null

  const occasion: Occasion | null = useMemo(() => {
    if (!submitted) return null
    if (submitted.kind === 'cigar') return cigarOccasion(submitted.cigar)
    const id = override ?? submitted.matchedId
    return (id && foodOccasion(id)) || UNKNOWN_OCCASION
  }, [submitted, override])

  const picks = useMemo(
    () => (occasion ? rankPairings(occasion, cabinet) : []),
    [occasion, cabinet],
  )
  const tips = useMemo(
    () => (occasion ? orderTips(occasion, cabinet) : []),
    [occasion, cabinet],
  )
  const knownCigar = useMemo(
    () => lookupCigarBrand(`${brand} ${line}`),
    [brand, line],
  )
  const links: NarrationLink[] = useMemo(
    () => cabinet.map((b) => ({ name: b.name, id: b.id })),
    [cabinet],
  )

  function submit(e: React.FormEvent) {
    e.preventDefault()
    let next: Submitted
    let occ: Occasion
    let request: PairingRequest
    if (kind === 'food') {
      const dish = text.trim()
      if (!dish) return
      const matched = matchFood(dish)
      next = { kind: 'food', text: dish, matchedId: matched?.id ?? null }
      occ = matched ?? UNKNOWN_OCCASION
      request = { kind: 'food', text: dish, reading: matched?.label }
    } else {
      const cigar = resolveCigar({ brand, line, strength, wrapper })
      next = { kind: 'cigar', cigar }
      occ = cigarOccasion(cigar)
      request = {
        kind: 'cigar',
        brand: cigar.brand || undefined,
        line: cigar.line || undefined,
        strength: cigar.strength,
        wrapper: cigar.wrapper ?? undefined,
      }
    }
    request.candidateIds = rankPairings(occ, cabinet).map((p) => p.bottle.id)
    setSubmitted(next)
    setOverride(null)
    requestNarration(request)
  }

  /** The one place the app reaches Haiku: an explicit pairing, signed in. */
  function requestNarration(request: PairingRequest) {
    const seq = ++narrationSeq.current
    if (!token) {
      setNarration({ status: 'signed-out' })
      return
    }
    setNarration({ status: 'loading' })
    getApi()
      .pairingNarration(request, token)
      .then((r) => {
        if (seq !== narrationSeq.current) return
        setNarration(
          r.narration ? { status: 'done', text: r.narration } : { status: 'unavailable' },
        )
      })
      .catch(() => {
        if (seq === narrationSeq.current) setNarration({ status: 'unavailable' })
      })
  }


  // The one display-sized field: what you're having, written on a single
  // rule like a line on a menu card.
  const bigInput =
    'font-display text-fg placeholder-muted/50 w-full border-0 border-b border-line ' +
    'bg-transparent px-0 pb-3 text-3xl outline-none transition-colors ' +
    'focus:border-accent sm:text-4xl'

  return (
    <div className="flex flex-col gap-10">
      <header>
        <h1 className="font-display text-fg text-[2.75rem] leading-[1.02] sm:text-6xl">
          Pairing
        </h1>
        <p className="text-muted mt-3 max-w-2xl text-[0.95rem]">
          Say what you’re having. dram suggests what to pour from your cabinet,
          and what to look for on a menu.
        </p>
      </header>

      <form onSubmit={submit} className="flex flex-col gap-7">
        <Segmented
          label="What are you pairing"
          value={kind}
          onChange={setKind}
          options={KIND_OPTIONS}
        />

        {kind === 'food' ? (
          <label className="flex flex-col gap-3">
            <span className={labelClass}>What are you having?</span>
            <input
              className={bigInput}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Ribeye, oysters, a cheese board…"
              maxLength={PAIRING_LIMITS.text}
              autoComplete="off"
              enterKeyHint="search"
            />
          </label>
        ) : (
          <div className="flex flex-col gap-6">
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
              <label className="flex flex-col gap-3">
                <span className={labelClass}>Brand (optional)</span>
                <input
                  className={bigInput}
                  list="cigar-brands"
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  placeholder="Padrón"
                  maxLength={PAIRING_LIMITS.field}
                  autoComplete="off"
                />
                <datalist id="cigar-brands">
                  {BRAND_NAMES.map((n) => (
                    <option key={n} value={n} />
                  ))}
                </datalist>
              </label>
              <label className="flex flex-col gap-3">
                <span className={labelClass}>Line or vitola (optional)</span>
                <input
                  className={bigInput}
                  value={line}
                  onChange={(e) => setLine(e.target.value)}
                  placeholder="1964 Anniversary"
                  maxLength={PAIRING_LIMITS.field}
                  autoComplete="off"
                />
              </label>
            </div>
            {knownCigar && (
              <p className="text-muted -mt-2 text-sm italic">
                {knownCigar.name} is usually {knownCigar.strength}
                {knownCigar.wrapper ? `, with a ${knownCigar.wrapper} wrapper` : ''}:{' '}
                {knownCigar.notes}.
              </p>
            )}
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <span className={labelClass}>Strength</span>
                <Segmented
                  label="Cigar strength"
                  value={strength}
                  onChange={setStrength}
                  options={STRENGTH_OPTIONS}
                />
              </div>
              <Field label="Wrapper (optional)">
                <select
                  className={inputClass}
                  value={wrapper}
                  onChange={(e) => setWrapper(e.target.value as Wrapper | '')}
                >
                  <option value="">Not sure</option>
                  {WRAPPERS.map((w) => (
                    <option key={w} value={w}>
                      {capitalize(w)}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          </div>
        )}

        <div>
          <button
            className={buttonClass}
            disabled={!cabinetSettled || (kind === 'food' && text.trim() === '')}
          >
            Pair it
          </button>
        </div>
      </form>

      {loadError && <Notice>Couldn’t load the cabinet: {loadError}</Notice>}
      {!all && !loadError && <Spinner label="Opening the cabinet…" />}

      {submitted && occasion && (
        <section className="flex flex-col gap-10" aria-live="polite">
          <div className="border-line border-t pt-10">
            <h2 className="font-display text-fg text-4xl leading-tight sm:text-5xl">
              With{' '}
              {submitted.kind === 'food' ? submitted.text : cigarLabel(submitted.cigar)}
            </h2>
            {submitted.kind === 'food' ? (
              <label className="text-muted mt-4 flex flex-wrap items-center gap-2 text-sm">
                <span>Read as</span>
                <select
                  className={`${fieldClass} max-w-full py-1.5`}
                  value={occasion.id}
                  onChange={(e) => setOverride(e.target.value)}
                >
                  {FOOD_OCCASIONS.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                  <option value={UNKNOWN_OCCASION.id}>Something else</option>
                </select>
              </label>
            ) : (
              <p className="text-muted mt-3 text-sm">
                {capitalize(submitted.cigar.strength)} strength, from{' '}
                {submitted.cigar.strengthSource}
                {submitted.cigar.wrapper ? `, ${submitted.cigar.wrapper} wrapper` : ''}
                {submitted.cigar.known ? `. ${capitalize(submitted.cigar.known.notes)}.` : '.'}
              </p>
            )}
            <p className="text-muted mt-3 max-w-2xl text-[0.95rem] leading-relaxed italic">
              {occasion.why}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-x-12 gap-y-12 lg:grid-cols-12">
            <section className="lg:col-span-7">
              <div className="border-line mb-3 border-b">
                <SectionTitle
                  hint={occasion.target ? 'from your cabinet' : 'your best-rated'}
                >
                  What to pour
                </SectionTitle>
              </div>

              {narration.status !== 'idle' && (
                <div className="border-line-soft mb-2 border-b pt-3 pb-7">
                  <PairingNarration
                    state={narration}
                    links={links}
                    onRequireAuth={onRequireAuth}
                  />
                </div>
              )}

              {loadError ? (
                <p className="text-muted pt-3 text-sm">
                  Couldn’t load your cabinet, so there’s nothing to rank. The
                  menu suggestions still apply.
                </p>
              ) : shelf.length === 0 ? (
                <p className="text-muted pt-3 text-sm">
                  Nothing on the shelf to pour. Log a bottle you own and it’ll be
                  ranked here.
                </p>
              ) : (
                <ol className="flex flex-col">
                  {picks.map((p, i) => (
                    <li key={p.bottle.id}>
                      <Row
                        rank={i + 1}
                        name={p.bottle.name}
                        detail={p.bottle.type}
                        score={occasion.target !== null ? p.score : undefined}
                        reason={p.reason}
                        onOpen={() => navigate(href.detail(p.bottle.id))}
                      />
                    </li>
                  ))}
                </ol>
              )}
            </section>

            <section className="lg:col-span-5">
              <div className="border-line mb-3 border-b">
                <SectionTitle hint="off a menu">What to order</SectionTitle>
              </div>
              {tips.length === 0 ? (
                <p className="text-muted pt-3 text-sm">
                  Pick the closest category above and dram will say what to look
                  for on the list.
                </p>
              ) : (
                <ul className="flex flex-col">
                  {tips.map((t) => (
                    <li key={t.text} className="border-line-soft border-b py-4 last:border-b-0">
                      <p className="font-display text-fg text-[1.15rem] leading-snug">
                        {capitalize(t.text)}
                      </p>
                      {t.favorite && (
                        <p className="text-muted mt-1.5 text-sm">
                          Like your <BottleLink bottle={t.favorite} />, which you
                          rated{' '}
                          <span className="text-warm tabular-nums">
                            {t.favorite.avgRating}
                          </span>{' '}
                          out of 10.
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </section>
      )}
    </div>
  )
}

function PairingNarration({
  state,
  links,
  onRequireAuth,
}: {
  state: NarrationState
  links: NarrationLink[]
  onRequireAuth: () => void
}) {
  if (state.status === 'idle') return null
  if (state.status === 'done') {
    return (
      <NarrationQuote>
        <Narration text={state.text} links={links} />
      </NarrationQuote>
    )
  }
  return (
    <NarrationQuote quiet>
      {state.status === 'loading' && (
        <span className="flex items-center gap-3">
          <span className="border-accent inline-block h-3.5 w-3.5 shrink-0 animate-spin rounded-full border border-t-transparent" />
          Thinking it over…
        </span>
      )}
      {state.status === 'unavailable' &&
        'The narrated pairing isn’t available right now. The ranked picks below stand on their own.'}
      {state.status === 'signed-out' && (
        <>
          <button
            type="button"
            onClick={onRequireAuth}
            className="text-accent hover:text-fg not-italic underline decoration-dotted underline-offset-2 transition-colors"
          >
            Sign in
          </button>{' '}
          and pair again for a narrated pairing that reasons over your whole
          cabinet.
        </>
      )}
    </NarrationQuote>
  )
}

function BottleLink({ bottle }: { bottle: Bottle }) {
  return (
    <button
      type="button"
      onClick={() => navigate(href.detail(bottle.id))}
      className="text-accent hover:text-accent-dim transition-colors"
    >
      {bottle.name}
    </button>
  )
}
