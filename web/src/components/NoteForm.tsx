/**
 * Log-or-edit-a-tasting-note form (auth-gated). Three free-text prose fields,
 * a 1–10 rating, and eight flavor-tag sliders (0..5). The wire fields are
 * always nose / palate / finish; coffee just wears them as aroma / flavor /
 * aftertaste. Coffee notes also take optional brew metadata (grinder, method,
 * grind size, ratio, time) with select-or-type suggestions from gear already
 * used. The radar preview updates live as the sliders move. Built phone-first:
 * single column, big tap targets, sliders that work with a thumb.
 *
 * With `editNote` set the form prefills and PUTs an edit (the API allows only
 * the note's author); otherwise it POSTs a new note.
 */
import { useState } from 'react'
import type { FlavorTags, NewNoteInput, NoteBrew, TastingNote } from '../lib/types'
import { EMPTY_FLAVOR, FLAVOR_AXES, isCoffee } from '../lib/types'
import { getApi } from '../lib/api'
import { NOTE_FIELD_LABELS } from '../lib/noteFields'
import { useAuth } from './AuthContext'
import RadarChart from './RadarChart'
import {
  Notice,
  Particular,
  bareFieldClass,
  buttonClass,
  ghostButtonClass,
  labelClass,
} from './ui'

export interface BrewSuggestions {
  grinders: string[]
  methods: string[]
}

interface Props {
  bottleId: string
  /** The bottle's beverage type — drives labels and the brew section. */
  bottleType: string
  /** Present when editing an existing note; prefills and PUTs instead. */
  editNote?: TastingNote
  /** Select-or-type options for the brew fields (from gear already used). */
  brewSuggestions?: BrewSuggestions
  /** Save through this instead of the signed-in API — the group-tasting
   *  guest path, which has a code rather than a token. */
  submitNote?: (input: NewNoteInput) => Promise<unknown>
  onSaved: () => void
  onCancel: () => void
}

export default function NoteForm({
  bottleId,
  bottleType,
  editNote,
  brewSuggestions,
  submitNote,
  onSaved,
  onCancel,
}: Props) {
  const { token } = useAuth()
  const [nose, setNose] = useState(editNote?.nose ?? '')
  const [palate, setPalate] = useState(editNote?.palate ?? '')
  const [finish, setFinish] = useState(editNote?.finish ?? '')
  const [rating, setRating] = useState(editNote?.rating ?? 7)
  const [flavor, setFlavor] = useState<FlavorTags>({
    ...EMPTY_FLAVOR,
    ...editNote?.flavorTags,
  })
  const [grinder, setGrinder] = useState(editNote?.brew?.grinder ?? '')
  const [method, setMethod] = useState(editNote?.brew?.method ?? '')
  const [grindSize, setGrindSize] = useState(editNote?.brew?.grindSize ?? '')
  const [ratio, setRatio] = useState(editNote?.brew?.ratio ?? '')
  const [time, setTime] = useState(editNote?.brew?.time ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const coffee = isCoffee(bottleType)
  const labels = NOTE_FIELD_LABELS[coffee ? 'coffee' : 'alcohol']
  const editing = Boolean(editNote)

  function setAxis(key: keyof FlavorTags, value: number) {
    setFlavor((f) => ({ ...f, [key]: value }))
  }

  function buildBrew(): NoteBrew | undefined {
    if (!coffee) return undefined
    const brew: NoteBrew = {}
    if (grinder.trim()) brew.grinder = grinder.trim()
    if (method.trim()) brew.method = method.trim()
    if (grindSize.trim()) brew.grindSize = grindSize.trim()
    if (ratio.trim()) brew.ratio = ratio.trim()
    if (time.trim()) brew.time = time.trim()
    return Object.keys(brew).length > 0 ? brew : undefined
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!token && !submitNote) return
    setBusy(true)
    setError(null)
    const input: NewNoteInput = {
      nose,
      palate,
      finish,
      rating,
      flavorTags: flavor,
      brew: buildBrew(),
    }
    try {
      const api = getApi()
      if (submitNote) await submitNote(input)
      else if (!token) return
      else if (editNote) await api.updateNote(bottleId, editNote.id, input, token)
      else await api.addNote(bottleId, input, token)
      onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save note')
      setBusy(false)
    }
  }

  // Prose fields grow with what's written (where the browser can), so the
  // form reads like the note it will become.
  const prose = `${bareFieldClass} field-sizing-content w-full resize-none leading-relaxed`

  return (
    // Sized by its container, not the screen: one column in the bottle page's
    // notes column, two where it's given the room.
    <form onSubmit={submit} className="@container flex flex-col gap-8">
      <div className="grid grid-cols-1 gap-x-10 gap-y-10 @3xl:grid-cols-2">
        {/* left: the rating, then the words, set like a finished note */}
        <div className="flex flex-col gap-8">
          <label className="flex flex-col gap-3">
            <span className="flex items-baseline justify-between">
              <span className={labelClass}>Rating</span>
              <span className="text-muted text-xs">
                <span className="font-display text-warm text-4xl tabular-nums">
                  {rating}
                </span>{' '}
                / 10
              </span>
            </span>
            <input
              type="range"
              min={1}
              max={10}
              step={1}
              value={rating}
              onChange={(e) => setRating(Number(e.target.value))}
              className="w-full"
              aria-label="Rating out of 10"
            />
          </label>

          <div className="border-line border-t">
            <Particular label={labels.nose}>
              <textarea
                className={prose}
                rows={2}
                placeholder={labels.nosePh}
                value={nose}
                onChange={(e) => setNose(e.target.value)}
              />
            </Particular>
            <Particular label={labels.palate}>
              <textarea
                className={prose}
                rows={2}
                placeholder={labels.palatePh}
                value={palate}
                onChange={(e) => setPalate(e.target.value)}
              />
            </Particular>
            <Particular label={labels.finish}>
              <textarea
                className={prose}
                rows={2}
                placeholder={labels.finishPh}
                value={finish}
                onChange={(e) => setFinish(e.target.value)}
              />
            </Particular>
          </div>

          {coffee && (
            <fieldset>
              <legend className="font-display text-fg mb-1 text-lg">
                How it was brewed
                <span className="text-muted font-body ml-2 text-xs italic">optional</span>
              </legend>
              <div className="border-line border-t">
                <Particular label="Grinder">
                  <input
                    className={`${bareFieldClass} w-full`}
                    list="brew-grinders"
                    value={grinder}
                    onChange={(e) => setGrinder(e.target.value)}
                    placeholder="Fellow Ode Gen 2"
                  />
                  <datalist id="brew-grinders">
                    {(brewSuggestions?.grinders ?? []).map((g) => (
                      <option key={g} value={g} />
                    ))}
                  </datalist>
                </Particular>
                <Particular label="Method">
                  <input
                    className={`${bareFieldClass} w-full`}
                    list="brew-methods"
                    value={method}
                    onChange={(e) => setMethod(e.target.value)}
                    placeholder="V60 pour over"
                  />
                  <datalist id="brew-methods">
                    {(brewSuggestions?.methods ?? []).map((m) => (
                      <option key={m} value={m} />
                    ))}
                  </datalist>
                </Particular>
                <Particular label="Grind size">
                  <input
                    className={`${bareFieldClass} w-full tabular-nums`}
                    value={grindSize}
                    onChange={(e) => setGrindSize(e.target.value)}
                    placeholder="4.33"
                  />
                </Particular>
                <Particular label="Ratio">
                  <input
                    className={`${bareFieldClass} w-full tabular-nums`}
                    value={ratio}
                    onChange={(e) => setRatio(e.target.value)}
                    placeholder="1:15"
                  />
                </Particular>
                <Particular label="Time">
                  <input
                    className={`${bareFieldClass} w-full tabular-nums`}
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                    placeholder="3:02"
                  />
                </Particular>
              </div>
            </fieldset>
          )}
        </div>

        {/* right: the flavor sliders and their live radar */}
        <div className="grid grid-cols-1 items-center gap-x-8 gap-y-4 @lg:grid-cols-2 @3xl:grid-cols-1">
          <div className="@lg:col-span-2 @3xl:col-span-1">
            <p className="font-display text-fg text-lg">Flavor</p>
            <p className="text-muted text-xs italic">
              Zero to five on each axis. The radar draws as you go.
            </p>
          </div>
          <RadarChart flavor={flavor} showValues size={240} />

          <div className="flex flex-col gap-3">
            {FLAVOR_AXES.map((key) => (
              <label key={key} className="flex items-center gap-3">
                <span className="text-muted w-16 text-sm capitalize">{key}</span>
                <input
                  type="range"
                  min={0}
                  max={5}
                  step={1}
                  value={flavor[key]}
                  onChange={(e) => setAxis(key, Number(e.target.value))}
                  className="flex-1"
                  aria-label={`${key} intensity`}
                />
                <span className="text-warm w-4 text-right text-sm tabular-nums">
                  {flavor[key]}
                </span>
              </label>
            ))}
          </div>
        </div>
      </div>

      {error && <Notice>{error}</Notice>}

      <div className="flex gap-3">
        <button className={buttonClass} disabled={busy}>
          {busy ? 'Saving…' : editing ? 'Save changes' : 'Save tasting note'}
        </button>
        <button
          type="button"
          className={ghostButtonClass}
          onClick={onCancel}
          disabled={busy}
        >
          Cancel
        </button>
      </div>
    </form>
  )
}
