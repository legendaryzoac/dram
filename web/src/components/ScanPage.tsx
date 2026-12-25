/**
 * Scan a label (route `#/scan`, scanner group only). A photo, taken here or
 * handed over from the list, is read by the API and ends one of three ways:
 *
 *   - new      — the add form, filled in, for the drinker to check and save;
 *   - logged   — the bottle it matches, with log a note / mark finished, and
 *                a way through to the form when it really is another one;
 *   - no luck  — what went wrong, and the camera again.
 *
 * Nothing is saved until the form is, or a status button is pressed.
 */
import { useEffect, useState } from 'react'
import type { Bottle, BottleStatus, ScanFields } from '../lib/types'
import { STATUS_LABELS, familyOf } from '../lib/types'
import { getApi } from '../lib/api'
import { peekPendingPhoto, setPendingPhoto, toScanJpeg } from '../lib/photo'
import { capitalize } from '../lib/recommend'
import { href, navigate } from '../lib/router'
import { findLogged } from '../lib/scan'
import { useAuth } from './AuthContext'
import BottleForm from './BottleForm'
import ScanButton from './ScanButton'
import { Notice, Spinner, buttonClass, ghostButtonClass } from './ui'

type Outcome =
  | { kind: 'read'; image: string; fields: ScanFields; logged: Bottle | null }
  | { kind: 'failed'; message: string }

async function scan(photo: Blob, token: string): Promise<Outcome> {
  try {
    const image = await toScanJpeg(photo)
    const api = getApi()
    const [result, bottles] = await Promise.all([
      api.scanLabel(image, token),
      api.listBottles(),
    ])
    if (!result.readable) {
      return {
        kind: 'failed',
        message:
          'Couldn’t make out a label. Try again with one bottle filling the frame, its label facing you and out of the glare.',
      }
    }
    const { fields } = result
    return { kind: 'read', image, fields, logged: findLogged(fields, bottles) }
  } catch (err) {
    return {
      kind: 'failed',
      message: `Couldn’t read the photo: ${err instanceof Error ? err.message : 'something went wrong'}.`,
    }
  }
}

export default function ScanPage({ onRequireAuth }: { onRequireAuth: () => void }) {
  const { token, canScan, loading } = useAuth()
  const [photo, setPhoto] = useState<Blob | null>(peekPendingPhoto)
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [addAnyway, setAddAnyway] = useState(false)

  useEffect(() => {
    setPendingPhoto(null)
    if (!photo || !token || !canScan) return
    let live = true
    scan(photo, token).then((o) => live && setOutcome(o))
    return () => {
      live = false
    }
  }, [photo, token, canScan])

  function take(next: Blob) {
    setOutcome(null)
    setAddAnyway(false)
    setPhoto(next)
  }

  if (loading) return <Spinner />

  if (outcome?.kind === 'read' && (!outcome.logged || addAnyway)) {
    return (
      <BottleForm
        initialFamily={outcome.fields.type && familyOf(outcome.fields.type.value)}
        scan={{ fields: outcome.fields, image: outcome.image, onRetake: take }}
      />
    )
  }

  return (
    <div className="mx-auto w-full max-w-2xl">
      <button
        onClick={() => navigate(href.list())}
        className="text-muted hover:text-accent mb-8 text-sm transition-colors"
      >
        ← Back
      </button>
      {!canScan ? (
        <>
          <Title>Scan a label</Title>
          <p className="text-muted mb-6">
            {token
              ? 'This account isn’t set up for scanning. You can still add a bottle by hand.'
              : 'Sign in to scan a label.'}
          </p>
          <button
            className={buttonClass}
            onClick={() => (token ? navigate(href.add()) : onRequireAuth())}
          >
            {token ? 'Add a bottle' : 'Sign in'}
          </button>
        </>
      ) : outcome?.kind === 'read' && outcome.logged ? (
        <Logged
          bottle={outcome.logged}
          image={outcome.image}
          token={token!}
          onAddAnyway={() => setAddAnyway(true)}
          onRetake={take}
        />
      ) : photo && !outcome ? (
        <>
          <Title>Scan a label</Title>
          <Spinner label="Reading the label…" />
        </>
      ) : (
        <>
          <Title>Scan a label</Title>
          {outcome?.kind === 'failed' ? (
            <div className="mb-6">
              <Notice>{outcome.message}</Notice>
            </div>
          ) : (
            <p className="text-muted mb-6">
              Photograph one bottle, or one bag of coffee, with its label facing you.
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <ScanButton onPhoto={take} className={buttonClass}>
              {outcome ? 'Try again' : 'Take a photo'}
            </ScanButton>
            <ScanButton onPhoto={take} library>
              Choose a photo
            </ScanButton>
            <button className={ghostButtonClass} onClick={() => navigate(href.add())}>
              Type it in
            </button>
          </div>
        </>
      )}
    </div>
  )
}

function Title({ children }: { children: string }) {
  return (
    <h1 className="font-display text-fg mb-8 text-[2.75rem] leading-[1.02] sm:text-6xl">
      {children}
    </h1>
  )
}

/** The scan matched something already logged. */
function Logged({
  bottle: initial,
  image,
  token,
  onAddAnyway,
  onRetake,
}: {
  bottle: Bottle
  image: string
  token: string
  onAddAnyway: () => void
  onRetake: (photo: Blob) => void
}) {
  const [bottle, setBottle] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const next: BottleStatus = bottle.status === 'cabinet' ? 'finished' : 'cabinet'

  async function move() {
    setBusy(true)
    setError(null)
    try {
      setBottle(await getApi().updateBottle(bottle.id, { status: next }, token))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save')
    }
    setBusy(false)
  }

  return (
    <>
      <p className="text-warm mb-3 text-sm italic">
        Already logged. {capitalize(STATUS_LABELS[bottle.status])}.
      </p>
      <Title>{bottle.name}</Title>
      <div className="flex items-start gap-6">
        <img
          src={`data:image/jpeg;base64,${image}`}
          alt="Your photo"
          className="border-line h-40 w-28 shrink-0 rounded-lg border object-cover"
        />
        <div className="text-muted min-w-0">
          <p className="text-lg italic">{bottle.producer}</p>
          <p className="mt-1 text-sm">
            {[bottle.vintage, bottle.region, bottle.abv > 0 && `${bottle.abv}%`]
              .filter(Boolean)
              .join(', ')}
          </p>
          <p className="mt-1 text-sm">
            {bottle.noteCount === 0
              ? 'Not yet tasted'
              : `${bottle.noteCount} ${bottle.noteCount === 1 ? 'note' : 'notes'}`}
          </p>
        </div>
      </div>
      {error && (
        <div className="mt-6">
          <Notice>{error}</Notice>
        </div>
      )}
      <div className="mt-8 flex flex-wrap gap-3">
        <button className={buttonClass} onClick={() => navigate(href.note(bottle.id))}>
          Log a note
        </button>
        <button className={ghostButtonClass} onClick={move} disabled={busy}>
          {busy ? 'Saving…' : next === 'finished' ? 'Mark finished' : 'Put on the shelf'}
        </button>
        <button className={ghostButtonClass} onClick={() => navigate(href.detail(bottle.id))}>
          Open its page
        </button>
      </div>
      <div className="border-line mt-10 flex flex-wrap items-center gap-3 border-t pt-6">
        <button className={ghostButtonClass} onClick={onAddAnyway}>
          Not this one? Add as new
        </button>
        <ScanButton onPhoto={onRetake}>Scan another</ScanButton>
      </div>
    </>
  )
}
