/**
 * Group tasting (route `#/tasting`, `#/tasting/:code`) — not in the nav; you
 * get here from the link a host shares.
 *
 *   - Host (signed in): open a tasting, get a code good for 8 hours, copy the
 *     share link, see how many notes have come in, end it early.
 *   - Guest (no account): type the code (or open the link) and a name, then
 *     log tasting notes against the bottles on the shelf.
 *
 * The guest screen is notes only. It never opens a bottle's detail page, so
 * a guest makes no recommendation or pairing calls; their notes still land on
 * the bottles like anyone's.
 *
 * Each tasting has its own grouped palate (TastingPalate): the host sees one
 * per tasting, guests see their table's fill in as they log. Guest notes
 * never count toward the owner's palate on the hub.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { BottleDetail, NewNoteInput, Tasting } from '../lib/types'
import { TASTING_LIMITS, TASTING_TTL_HOURS, formatCode, onShelf } from '../lib/types'
import { ApiError, getApi } from '../lib/api'
import {
  clearGuestSession,
  loadGuestSession,
  saveGuestSession,
  shareLink,
  timeLeft,
  type GuestSession,
} from '../lib/tasting'
import { loadCorpus, tastingPalate } from '../lib/hub'
import { useAuth } from './AuthContext'
import NoteForm from './NoteForm'
import TastingPalate from './TastingPalate'
import {
  Notice,
  SectionTitle,
  Spinner,
  buttonClass,
  dangerButtonClass,
  displayInputClass,
  ghostButtonClass,
  labelClass,
} from './ui'

interface Props {
  /** From `#/tasting/:code` — prefills the join form. */
  initialCode?: string
  onRequireAuth: () => void
}

/** Re-render every 30s so countdowns stay honest. */
function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(t)
  }, [intervalMs])
  return now
}

export default function TastingPage({ initialCode, onRequireAuth }: Props) {
  const { token } = useAuth()
  const [session, setSession] = useState<GuestSession | null>(() => {
    const s = loadGuestSession()
    // A link for a different tasting wins over a stale session.
    if (s && initialCode && formatCode(initialCode) !== formatCode(s.code)) return null
    return s
  })
  const [endedNotice, setEndedNotice] = useState<string | null>(null)

  const leave = useCallback((why?: string) => {
    clearGuestSession()
    setSession(null)
    setEndedNotice(why ?? null)
  }, [])

  const update = useCallback((s: GuestSession) => {
    saveGuestSession(s)
    setSession(s)
  }, [])

  return (
    <div className="flex flex-col gap-12">
      <header>
        <h1 className="font-display text-fg text-[2.75rem] leading-[1.02] sm:text-6xl">
          {session ? session.invite.label : 'Group tasting'}
        </h1>
        {!session && (
          <p className="text-muted mt-3 max-w-2xl text-[0.95rem] leading-relaxed">
            Taste together. The host opens a tasting and shares a code; guests
            log their notes from their own phones, no account needed.
          </p>
        )}
      </header>

      {endedNotice && <Notice tone="soft">{endedNotice}</Notice>}

      {session ? (
        <GuestView session={session} onUpdate={update} onLeave={leave} />
      ) : (
        <div className="grid grid-cols-1 gap-x-12 gap-y-14 lg:grid-cols-12">
          {token && (
            <div className="lg:col-span-7">
              <HostPanel token={token} />
            </div>
          )}
          <div className={token ? 'lg:col-span-5' : 'max-w-md lg:col-span-6'}>
            <JoinPanel
              initialCode={initialCode}
              onJoined={(s) => {
                setEndedNotice(null)
                update(s)
              }}
            />
            {!token && (
              <p className="text-muted mt-8 text-sm">
                Hosting?{' '}
                <button
                  onClick={onRequireAuth}
                  className="text-accent hover:text-fg underline decoration-dotted underline-offset-2 transition-colors"
                >
                  Sign in
                </button>{' '}
                to open a tasting and get a code.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

// ---- guest: join ----

function JoinPanel({
  initialCode,
  onJoined,
}: {
  initialCode?: string
  onJoined: (s: GuestSession) => void
}) {
  const [code, setCode] = useState(initialCode ? formatCode(initialCode) : '')
  const [taster, setTaster] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function join(e: React.FormEvent) {
    e.preventDefault()
    const name = taster.trim()
    if (!code.trim() || !name) return
    setBusy(true)
    setError(null)
    try {
      const invite = await getApi().getTasting(code)
      onJoined({ code: formatCode(code), taster: name, invite, logged: [] })
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 404
          ? 'No tasting with that code — check it with your host.'
          : err instanceof ApiError && err.status === 410
            ? 'That tasting has ended.'
            : err instanceof Error
              ? err.message
              : 'Could not join',
      )
      setBusy(false)
    }
  }

  return (
    <section>
      <div className="border-line mb-6 border-b">
        <SectionTitle hint="no account needed">Join a tasting</SectionTitle>
      </div>
      <form onSubmit={join} className="flex flex-col gap-7">
        <label className="flex flex-col gap-2">
          <span className={labelClass}>Code from your host</span>
          <input
            className={`${displayInputClass} tracking-[0.12em] uppercase tabular-nums`}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="XXXX-XXXX"
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            maxLength={12}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className={labelClass}>Your name</span>
          <input
            className="border-line placeholder-muted/50 focus:border-accent text-fg w-full border-0 border-b bg-transparent px-0 py-2 text-lg outline-none transition-colors focus-visible:outline-none"
            value={taster}
            onChange={(e) => setTaster(e.target.value)}
            placeholder="Sam"
            maxLength={TASTING_LIMITS.taster}
            autoComplete="given-name"
          />
        </label>
        {error && <Notice>{error}</Notice>}
        <div>
          <button className={buttonClass} disabled={busy || !code.trim() || !taster.trim()}>
            {busy ? 'Checking…' : 'Join the tasting'}
          </button>
        </div>
      </form>
    </section>
  )
}

// ---- guest: log notes ----

function GuestView({
  session,
  onUpdate,
  onLeave,
}: {
  session: GuestSession
  onUpdate: (s: GuestSession) => void
  onLeave: (why?: string) => void
}) {
  const now = useNow()
  const [details, setDetails] = useState<BottleDetail[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  // Bumped after a save (and every minute) so the table's palate keeps up.
  const [reload, setReload] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setReload((r) => r + 1), 60_000)
    return () => clearInterval(t)
  }, [])

  const expired = Date.parse(session.invite.expiresAt) <= now
  useEffect(() => {
    if (expired) onLeave('That tasting has ended — thanks for pouring along.')
  }, [expired, onLeave])

  useEffect(() => {
    let live = true
    loadCorpus(getApi())
      .then((d) => {
        if (live) {
          setDetails(d)
          setError(null)
        }
      })
      .catch((e: Error) => live && setError(e.message))
    return () => {
      live = false
    }
  }, [reload])

  const bottles = useMemo(
    () => (details ? details.map((d) => d.bottle).filter(onShelf) : null),
    [details],
  )
  const table = useMemo(
    () => (details ? tastingPalate(details, session.invite.id) : null),
    [details, session.invite.id],
  )

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = (bottles ?? []).slice().sort((a, b) => a.name.localeCompare(b.name))
    if (!q) return list
    return list.filter((b) =>
      [b.name, b.producer, b.type, b.region].some((f) => f.toLowerCase().includes(q)),
    )
  }, [bottles, query])

  async function submit(bottleId: string, input: NewNoteInput) {
    try {
      await getApi().addTastingNote(session.code, bottleId, {
        ...input,
        taster: session.taster,
      })
    } catch (err) {
      if (err instanceof ApiError && (err.status === 410 || err.status === 404)) {
        onLeave('Your host has ended this tasting — the notes you saved are kept.')
      }
      throw err
    }
  }

  return (
    <>
      <div className="border-line -mt-6 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-3 border-b pb-8">
        <p className="text-muted text-[0.95rem] leading-relaxed">
          Tasting as <span className="text-fg">{session.taster}</span>. Code{' '}
          <span className="text-accent tracking-[0.08em] tabular-nums">
            {formatCode(session.code)}
          </span>
          , ends in {timeLeft(session.invite.expiresAt, now)}.
          {session.logged.length > 0 &&
            ` You’ve logged ${session.logged.length} ${
              session.logged.length === 1 ? 'bottle' : 'bottles'
            }.`}
        </p>
        <button className={ghostButtonClass} onClick={() => onLeave()}>
          Leave
        </button>
      </div>

      {table && (
        <section>
          <div className="border-line mb-5 border-b">
            <SectionTitle hint="everyone’s notes at this tasting">
              The table’s palate
            </SectionTitle>
          </div>
          <TastingPalate palate={table} />
        </section>
      )}

      <section>
        <div className="border-line mb-4 border-b">
          <SectionTitle hint="open one to log what you taste">On the shelf</SectionTitle>
        </div>
        <input
          className="border-line placeholder-muted/60 focus:border-accent text-fg mb-2 w-full border-0 border-b bg-transparent px-0 py-2.5 text-[0.95rem] outline-none transition-colors focus-visible:outline-none"
          placeholder="Find a bottle…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Find a bottle"
        />
        {error && <Notice>{error}</Notice>}
        {!bottles && !error && <Spinner label="Loading the shelf…" />}
        {bottles && shown.length === 0 && (
          <p className="text-muted py-4 text-sm italic">Nothing on the shelf matches.</p>
        )}
        <ul>
          {shown.map((b) => {
            const logged = session.logged.includes(b.id)
            return (
              <li key={b.id} className="border-line-soft border-b last:border-b-0">
                <button
                  className="group flex min-h-[44px] w-full items-baseline gap-3 py-3.5 text-left"
                  onClick={() => setOpen(open === b.id ? null : b.id)}
                  aria-expanded={open === b.id}
                >
                  <span className="min-w-0">
                    <span className="font-display text-fg group-hover:text-accent block truncate text-[1.2rem] transition-colors">
                      {b.name}
                    </span>
                    <span className="text-muted mt-0.5 block truncate text-sm">
                      <span className="italic">{b.producer}</span>,{' '}
                      {[capitalizeFirst(b.type), b.region, b.abv > 0 && `${b.abv}%`]
                        .filter(Boolean)
                        .join(', ')}
                    </span>
                  </span>
                  {/* On a phone the leader gives way so the name keeps its room. */}
                  <span className="leader self-center max-sm:hidden" aria-hidden />
                  <span className="ml-auto shrink-0 self-center text-sm">
                    {open === b.id ? (
                      <span className="text-muted">Close</span>
                    ) : logged ? (
                      <span className="text-accent">Logged ✓</span>
                    ) : (
                      <span className="text-accent">
                        Log<span className="max-sm:hidden"> a note</span>
                      </span>
                    )}
                  </span>
                </button>
                {open === b.id && (
                  <div className="pt-2 pb-10">
                    <NoteForm
                      bottleId={b.id}
                      bottleType={b.type}
                      submitNote={(input) => submit(b.id, input)}
                      onSaved={() => {
                        setOpen(null)
                        setReload((r) => r + 1)
                        if (!logged) {
                          onUpdate({ ...session, logged: [...session.logged, b.id] })
                        }
                      }}
                      onCancel={() => setOpen(null)}
                    />
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      </section>
    </>
  )
}

function capitalizeFirst(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

// ---- host ----

function HostPanel({ token }: { token: string }) {
  const now = useNow()
  const [tastings, setTastings] = useState<Tasting[] | null>(null)
  const [label, setLabel] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const [reload, setReload] = useState(0)
  const [details, setDetails] = useState<BottleDetail[] | null>(null)
  const [openPast, setOpenPast] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    const api = getApi()
    Promise.all([api.listTastings(token), loadCorpus(api)])
      .then(([list, corpus]) => {
        if (!live) return
        setTastings(list)
        setDetails(corpus)
      })
      .catch((e: Error) => live && setError(e.message))
    return () => {
      live = false
    }
  }, [token, reload])

  const palateOf = (t: Tasting) => (details ? tastingPalate(details, t.id) : null)

  async function start(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await getApi().createTasting({ label: label.trim() || undefined }, token)
      setLabel('')
      setReload((r) => r + 1)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open a tasting')
    } finally {
      setBusy(false)
    }
  }

  async function end(code: string) {
    setError(null)
    try {
      await getApi().endTasting(code, token)
      setReload((r) => r + 1)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not end it')
    }
  }

  async function copy(code: string) {
    const link = shareLink(code)
    try {
      await navigator.clipboard.writeText(link)
      setCopied(code)
      setTimeout(() => setCopied((c) => (c === code ? null : c)), 2000)
    } catch {
      window.prompt('Copy this link', link)
    }
  }

  // An expired tasting can still read "live" until the next list; go by the clock.
  const isLive = (t: Tasting) => t.status === 'live' && Date.parse(t.expiresAt) > now
  const live = (tastings ?? []).filter(isLive)
  const past = (tastings ?? []).filter((t) => !isLive(t))

  return (
    <section>
      <div className="border-line mb-6 border-b">
        <SectionTitle hint={`codes last ${TASTING_TTL_HOURS} hours`}>Host a tasting</SectionTitle>
      </div>
      <form onSubmit={start} className="flex flex-col gap-5 sm:flex-row sm:items-end">
        <label className="flex flex-1 flex-col gap-1">
          <span className={labelClass}>Name it (optional)</span>
          <input
            className="border-line placeholder-muted/50 focus:border-accent text-fg w-full border-0 border-b bg-transparent px-0 py-2 text-lg outline-none transition-colors focus-visible:outline-none"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Islay night"
            maxLength={TASTING_LIMITS.label}
          />
        </label>
        <button className={buttonClass} disabled={busy}>
          {busy ? 'Opening…' : 'Start a tasting'}
        </button>
      </form>

      {error && (
        <div className="mt-4">
          <Notice>{error}</Notice>
        </div>
      )}
      {!tastings && !error && <Spinner label="Loading your tastings…" />}

      {/* A live tasting: the code is the thing people read across a table,
          so it is the largest type on the page, in brass. */}
      {live.length > 0 && (
        <ul className="mt-10 flex flex-col gap-10">
          {live.map((t) => (
            <li key={t.id} className="border-accent/50 border-y py-6">
              <p className="text-muted text-sm">
                <span className="text-fg">{t.label}</span>, live now
              </p>
              <p className="font-display text-accent mt-2 text-5xl tracking-[0.08em] tabular-nums select-all sm:text-6xl">
                {formatCode(t.code)}
              </p>
              <p className="text-muted mt-3 text-sm">
                Ends in {timeLeft(t.expiresAt, now)}. {t.noteCount}{' '}
                {t.noteCount === 1 ? 'note' : 'notes'} so far.
              </p>
              <div className="mt-5 flex flex-wrap gap-3">
                <button className={buttonClass} onClick={() => copy(t.code)}>
                  {copied === t.code ? 'Link copied' : 'Copy the link'}
                </button>
                <button className={ghostButtonClass} onClick={() => setReload((r) => r + 1)}>
                  Refresh
                </button>
                <button className={dangerButtonClass} onClick={() => end(t.code)}>
                  End the tasting
                </button>
              </div>
              {palateOf(t) && (
                <div className="border-line-soft mt-6 border-t pt-6">
                  <TastingPalate palate={palateOf(t)!} linkBottles />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {past.length > 0 && (
        <div className="mt-10">
          <p className="font-display text-accent text-lg">Earlier tastings</p>
          <ul>
            {past.map((t) => {
              const shown = openPast === t.id
              const palate = palateOf(t)
              return (
                <li key={t.id} className="border-line-soft border-b last:border-b-0">
                  <button
                    className="group flex min-h-[44px] w-full items-baseline gap-3 py-3 text-left"
                    onClick={() => setOpenPast(shown ? null : t.id)}
                    aria-expanded={shown}
                  >
                    <span className="min-w-0">
                      <span className="font-display text-fg group-hover:text-accent block truncate text-[1.1rem] transition-colors">
                        {t.label}
                      </span>
                      <span className="text-muted block text-xs">
                        {new Date(t.createdAt).toLocaleDateString()},{' '}
                        {t.noteCount} {t.noteCount === 1 ? 'note' : 'notes'},{' '}
                        {t.endedAt ? 'ended early' : 'expired'}
                      </span>
                    </span>
                    <span className="leader self-center" aria-hidden />
                    <span className="text-accent shrink-0 self-center text-sm">
                      {shown ? 'Close' : 'Palate'}
                    </span>
                  </button>
                  {shown && palate && (
                    <div className="pt-2 pb-6">
                      <TastingPalate palate={palate} linkBottles />
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      )}

      <p className="text-muted mt-10 text-sm leading-relaxed">
        Guests log notes on bottles on the shelf, under their own name. They can’t
        edit bottles or notes, and get no recommendations or pairing. Their notes
        make up each tasting’s palate and stay off yours.
      </p>
    </section>
  )
}
