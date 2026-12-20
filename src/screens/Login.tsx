import { useEffect, useId, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { FormEvent } from 'react'
import { CloudCheck, CloudSlash, DeviceMobile, Eye, EyeSlash } from '@phosphor-icons/react'
import { ApiError, requestPasswordReset, signIn } from '../lib/api'
import { hostOf, SERVER } from '../lib/config'
import { health } from '../lib/remote'
import { DEMO_PASSWORD } from '../lib/seed'
import { Button, FieldError, Sheet } from '../components/ui'
import { LogoMark } from '../components/Logo'
import { ServerSheet } from '../components/ServerSheet'

export function Login() {
  const [email, setEmail] = useState(() => {
    try {
      return localStorage.getItem('wellbeing.lastEmail') ?? ''
    } catch {
      return ''
    }
  })
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(true)
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ message: string; field?: string } | null>(null)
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

  async function submit(e: FormEvent) {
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
      const er = err as ApiError
      setError({ message: er.message, field: er.field })
      if (er.field === 'email') emailRef.current?.focus()
      else pwRef.current?.select()
      setBusy(false)
    }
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

      <form className="login-form" onSubmit={submit} noValidate>
        <p className="login-lede">Use the email and password your agency gave you. Caregivers and office staff sign in here.</p>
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
            aria-invalid={error?.field === 'email'}
            aria-describedby={error?.field === 'email' ? errId : undefined}
          />
          {error?.field === 'email' && <FieldError id={errId}>{error.message}</FieldError>}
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
              aria-invalid={!!error && error.field !== 'email'}
              aria-describedby={error && error.field !== 'email' ? errId : undefined}
            />
            <button type="button" className="affix-end" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'}>
              {show ? <EyeSlash size={22} /> : <Eye size={22} />}
            </button>
          </div>
          {error && error.field !== 'email' && <FieldError id={errId}>{error.message}</FieldError>}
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

      <div className="login-foot">
        {demo && (
          <section className="demo" aria-labelledby="demo-h">
            <h2 id="demo-h">Just looking around?</h2>
            <p>
              Sign in as a caregiver with <span className="num">maya@wellbeing.test</span>, or as the office with{' '}
              <span className="num">admin@wellbeing.test</span>. The password for both is <span className="num">{DEMO_PASSWORD}</span>.
            </p>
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
                  setError({ message: (err as ApiError).message })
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
