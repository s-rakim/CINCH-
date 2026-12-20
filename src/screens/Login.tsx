import { useEffect, useId, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { FormEvent } from 'react'
import { CloudCheck, CloudSlash, DeviceMobile, Eye, EyeSlash } from '@phosphor-icons/react'
import { ApiError, checkEmail, requestPasswordReset, signIn } from '../lib/api'
import { hostOf, SERVER } from '../lib/config'
import { health } from '../lib/remote'
import { DEMO_PASSWORD } from '../lib/seed'
import { Button, FieldError, Sheet } from '../components/ui'
import { LogoMark } from '../components/Logo'
import { ServerSheet } from '../components/ServerSheet'

const DEMO_ACCOUNTS = [
  { email: 'maya@wellbeing.test', firstName: 'Maya', label: 'Caregiver' },
  { email: 'admin@wellbeing.test', firstName: 'Jordan', label: 'Office admin' },
  { email: 'carol@wellbeing.test', firstName: 'Carol', label: 'Family' },
]

export function Login() {
  const [step, setStep] = useState<'email' | 'password'>('email')
  const [email, setEmail] = useState(() => {
    try {
      return localStorage.getItem('wellbeing.lastEmail') ?? ''
    } catch {
      return ''
    }
  })
  const [password, setPassword] = useState('')
  const [firstName, setFirstName] = useState('')
  const [remember, setRemember] = useState(true)
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [resetOpen, setResetOpen] = useState(false)
  const [resetSent, setResetSent] = useState<string | null>(null)
  const pwRef = useRef<HTMLInputElement>(null)
  const emailRef = useRef<HTMLInputElement>(null)
  const errId = useId()
  const navigate = useNavigate()
  const [serverOpen, setServerOpen] = useState(false)
  // Server mode: is it reachable, and does it have the sample accounts?
  const [status, setStatus] = useState<'checking' | 'up' | 'down'>(SERVER ? 'checking' : 'up')
  const [demo, setDemo] = useState(!SERVER)
  useEffect(() => {
    if (!SERVER) return
    let gone = false
    health()
      .then((h) => {
        if (gone) return
        setStatus('up')
        setDemo(h.demo)
      })
      .catch(() => !gone && setStatus('down'))
    return () => {
      gone = true
    }
  }, [])

  async function submitEmail(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const r = await checkEmail(email)
      setFirstName(r.firstName)
      setStep('password')
      requestAnimationFrame(() => pwRef.current?.focus())
    } catch (err) {
      setError((err as ApiError).message)
      emailRef.current?.focus()
    } finally {
      setBusy(false)
    }
  }

  async function submitPassword(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      try {
        if (remember) localStorage.setItem('wellbeing.lastEmail', email.trim().toLowerCase())
      } catch {
        /* storage blocked */
      }
      // Land on home after sign-in, whatever deep link the login screen was shown on.
      navigate('/', { replace: true })
      await signIn(email, password, remember)
    } catch (err) {
      setError((err as ApiError).message)
      pwRef.current?.select()
      setBusy(false)
    }
  }

  function fillDemo(account: (typeof DEMO_ACCOUNTS)[number]) {
    setEmail(account.email)
    setPassword(DEMO_PASSWORD)
    setFirstName(account.firstName)
    setError(null)
    setStep('password')
  }

  return (
    <main className="login">
      <div className="login-brand" role="img" aria-label="Wellbeing Assistance and Care">
        <LogoMark size={40} />
        <span className="wordmark" aria-hidden="true">
          <span className="wordmark-name">Wellbeing</span>
          <span className="wordmark-rest">Assistance and Care</span>
        </span>
      </div>
      <h1 className="login-title">Sign in</h1>

      {step === 'email' ? (
        <form className="login-form" onSubmit={submitEmail} noValidate>
          <p className="login-lede">Use the email your agency has on file.</p>
          <div className="field">
            <label className="label" htmlFor="email">
              Email
            </label>
            <input
              ref={emailRef}
              id="email"
              className="input"
              type="email"
              inputMode="email"
              autoComplete="username"
              spellCheck={false}
              placeholder="name@agency.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={!!error}
              aria-describedby={error ? errId : undefined}
            />
            <FieldError id={errId}>{error}</FieldError>
          </div>
          <Button type="submit" size="lg" block loading={busy}>
            Continue
          </Button>
        </form>
      ) : (
        <form className="login-form" onSubmit={submitPassword} noValidate>
          <div className="login-account">
            <span className="login-account-text">
              <span className="row-title">{firstName}</span>
              <span className="row-sub">{email.trim().toLowerCase()}</span>
            </span>
            <Button
              variant="text"
              size="sm"
              onClick={() => {
                setStep('email')
                setPassword('')
                setError(null)
              }}
            >
              Change
            </Button>
          </div>
          <div className="field">
            <label className="label" htmlFor="password">
              Password
            </label>
            <div className="affix">
              <input
                ref={pwRef}
                id="password"
                className="input"
                type={show ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-invalid={!!error}
                aria-describedby={error ? errId : undefined}
              />
              <button type="button" className="affix-end" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'}>
                {show ? <EyeSlash size={22} /> : <Eye size={22} />}
              </button>
            </div>
            <FieldError id={errId}>{error}</FieldError>
          </div>
          <label className="check-row is-bare">
            <input type="checkbox" className="check" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            <span>Keep me signed in on this phone</span>
          </label>
          <Button type="submit" size="lg" block loading={busy}>
            Sign in
          </Button>
          <Button variant="text" block onClick={() => setResetOpen(true)}>
            Forgot password?
          </Button>
        </form>
      )}

      <div className="login-foot">
        {demo && (
          <section className="demo" aria-labelledby="demo-h">
            <h2 id="demo-h">Just looking around?</h2>
            <p>
              Sign in to an account with sample data. The password for each is <span className="num">{DEMO_PASSWORD}</span>.
            </p>
            <div className="demo-actions">
              {DEMO_ACCOUNTS.map((a) => (
                <Button key={a.email} variant="secondary" onClick={() => fillDemo(a)}>
                  {a.label}
                </Button>
              ))}
            </div>
          </section>
        )}

        <div className={`login-server ${status === 'down' ? 'is-down' : ''}`}>
          <span className="login-server-icon" aria-hidden="true">
            {!SERVER ? <DeviceMobile size={20} /> : status === 'down' ? <CloudSlash size={20} /> : <CloudCheck size={20} />}
          </span>
          <span className="login-server-text">
            {!SERVER ? 'Sample data on this phone' : status === 'down' ? `Can’t reach ${hostOf(SERVER)}` : `Server: ${hostOf(SERVER)}`}
          </span>
          <Button variant="text" size="sm" onClick={() => setServerOpen(true)}>
            Change
          </Button>
        </div>
      </div>

      <ServerSheet open={serverOpen} onClose={() => setServerOpen(false)} />

      <Sheet
        open={resetOpen}
        onClose={() => {
          setResetOpen(false)
          setResetSent(null)
        }}
        title="Reset your password"
        footer={
          resetSent ? (
            <Button
              onClick={() => {
                setResetOpen(false)
                setResetSent(null)
              }}
            >
              Done
            </Button>
          ) : (
            <Button
              loading={busy}
              onClick={async () => {
                setBusy(true)
                try {
                  const r = await requestPasswordReset(email)
                  setResetSent(r.sentTo)
                } catch (err) {
                  setError((err as ApiError).message)
                  setResetOpen(false)
                } finally {
                  setBusy(false)
                }
              }}
              disabled={!email.trim()}
            >
              Send reset link
            </Button>
          )
        }
      >
        {resetSent ? (
          <p>
            If <strong>{resetSent}</strong> has an account, a reset link is on its way. It expires in 30 minutes.
          </p>
        ) : (
          <p>We’ll email a reset link to {email.trim() ? <strong>{email.trim().toLowerCase()}</strong> : 'your work email'}.</p>
        )}
      </Sheet>
    </main>
  )
}
