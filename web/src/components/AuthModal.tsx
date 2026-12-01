/**
 * Sign-in modal. Real mode drives the Cognito email/password + new-password
 * flow (mirrors fit/web). In mock/dev mode it also offers a one-tap demo
 * "signed in" toggle so every write flow is exercisable in preview without a
 * configured Cognito pool.
 */
import { useState } from 'react'
import type {
  CognitoUser,
  CognitoUserSession,
} from 'amazon-cognito-identity-js'
import { completeNewPassword, signIn, AUTH_CONFIGURED } from '../lib/auth'
import { USE_MOCK } from '../lib/api'
import { useAuth } from './AuthContext'
import { buttonClass, ghostButtonClass, labelClass, Notice } from './ui'

type Phase =
  | { phase: 'login' }
  | { phase: 'new-password'; user: CognitoUser }

export default function AuthModal({ onClose }: { onClose: () => void }) {
  const { signInWithSession, enterDemo } = useAuth()
  const [phase, setPhase] = useState<Phase>({ phase: 'login' })
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  function done(session: CognitoUserSession) {
    signInWithSession(session)
    onClose()
  }

  async function submitLogin(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const result = await signIn(email.trim(), password)
      if (result.kind === 'success') done(result.session)
      else setPhase({ phase: 'new-password', user: result.user })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed')
    } finally {
      setBusy(false)
    }
  }

  async function submitNewPassword(e: React.FormEvent, user: CognitoUser) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      done(await completeNewPassword(user, password))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not set password')
    } finally {
      setBusy(false)
    }
  }

  // Fields on a rule, as everywhere else in dram.
  const ruledInput =
    'border-line focus:border-accent text-fg w-full border-0 border-b bg-transparent ' +
    'px-0 py-2 text-base outline-none transition-colors focus-visible:outline-none ' +
    'disabled:opacity-50'

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="border-line bg-panel w-full max-w-sm rounded-xl border px-7 pt-6 pb-7"
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-2 flex items-baseline justify-between">
          <h2 id="auth-title" className="font-display text-fg text-3xl">
            Sign in
          </h2>
          <button
            onClick={onClose}
            className="text-muted hover:text-fg -mr-2 flex h-11 w-11 items-center justify-center text-2xl leading-none transition-colors"
            aria-label="Close"
          >
            ×
          </button>
        </div>

        {phase.phase === 'login' ? (
          <form onSubmit={submitLogin} className="flex flex-col gap-5">
            <p className="text-muted text-sm leading-relaxed">
              Anyone can browse. Sign in to add bottles and log notes.
            </p>
            <label className="flex flex-col gap-1">
              <span className={labelClass}>Email</span>
              <input
                className={ruledInput}
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={!AUTH_CONFIGURED}
                required
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className={labelClass}>Password</span>
              <input
                className={ruledInput}
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={!AUTH_CONFIGURED}
                required
              />
            </label>
            {error && <Notice>{error}</Notice>}
            {!AUTH_CONFIGURED && (
              <p className="text-muted text-xs italic">
                Accounts aren’t set up in this build. Use demo mode below.
              </p>
            )}
            <button
              className={`${buttonClass} w-full`}
              disabled={busy || !AUTH_CONFIGURED}
            >
              {busy ? 'Signing in…' : 'Sign in'}
            </button>

            {USE_MOCK && (
              <>
                <div className="text-muted my-1 flex items-center gap-3 text-xs">
                  <span className="bg-line h-px flex-1" />
                  or
                  <span className="bg-line h-px flex-1" />
                </div>
                <button
                  type="button"
                  className={`${ghostButtonClass} w-full`}
                  onClick={() => {
                    enterDemo()
                    onClose()
                  }}
                >
                  Continue in demo mode
                </button>
                <p className="text-muted -mt-2 text-center text-xs italic">
                  Changes in demo mode stay in this browser.
                </p>
              </>
            )}
          </form>
        ) : (
          <form
            onSubmit={(e) => submitNewPassword(e, phase.user)}
            className="flex flex-col gap-5"
          >
            <p className="text-muted text-sm leading-relaxed">
              Choose a password to finish setting up your account. Use at least
              12 characters.
            </p>
            <label className="flex flex-col gap-1">
              <span className={labelClass}>New password</span>
              <input
                className={ruledInput}
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={12}
                required
              />
            </label>
            {error && <Notice>{error}</Notice>}
            <button className={`${buttonClass} w-full`} disabled={busy}>
              {busy ? 'Saving…' : 'Set password'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
