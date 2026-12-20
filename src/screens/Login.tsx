import { useId, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { FormEvent } from 'react'
import { ArrowLeft, Eye, EyeOff, Mail } from 'lucide-react'
import { ApiError, checkEmail, requestPasswordReset, signIn } from '../lib/api'
import { DEMO_PASSWORD } from '../lib/seed'
import { Button, FieldError, Sheet } from '../components/ui'
import { LogoMark } from '../components/Logo'

export function Login() {
  const [step, setStep] = useState<'email' | 'password'>('email')
  const [email, setEmail] = useState(() => {
    try {
      return localStorage.getItem('cinch.lastEmail') ?? ''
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
        if (remember) localStorage.setItem('cinch.lastEmail', email.trim().toLowerCase())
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

  function fillDemo(addr: string) {
    setEmail(addr)
    setPassword(DEMO_PASSWORD)
    setFirstName(addr.startsWith('admin') ? 'Jordan' : 'Maya')
    setError(null)
    setStep('password')
  }

  return (
    <main className="login">
      <div className="login-brand">
        <LogoMark size={56} />
        <p className="wordmark">Cinch</p>
        <p className="login-tag">Your visits, tasks and time card in one place.</p>
      </div>

      {step === 'email' ? (
        <form className="login-form" onSubmit={submitEmail} noValidate>
          <div className="field">
            <label className="label" htmlFor="email">
              Work email
            </label>
            <div className="input-affix">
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
              <Mail className="affix" size={20} aria-hidden="true" />
            </div>
            <FieldError id={errId}>{error}</FieldError>
          </div>
          <Button type="submit" size="lg" block loading={busy}>
            Continue
          </Button>
        </form>
      ) : (
        <form className="login-form" onSubmit={submitPassword} noValidate>
          <button
            type="button"
            className="login-who"
            onClick={() => {
              setStep('email')
              setPassword('')
              setError(null)
            }}
          >
            <ArrowLeft size={18} aria-hidden="true" />
            <span>
              <strong>Welcome back, {firstName}</strong>
              <span>{email.trim().toLowerCase()}</span>
            </span>
          </button>
          <div className="field">
            <label className="label" htmlFor="password">
              Password
            </label>
            <div className="input-affix">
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
              <button type="button" className="affix-btn" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'}>
                {show ? <EyeOff size={20} /> : <Eye size={20} />}
              </button>
            </div>
            <FieldError id={errId}>{error}</FieldError>
          </div>
          <label className="remember">
            <input type="checkbox" className="switch" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            <span>Keep me signed in on this phone</span>
          </label>
          <Button type="submit" size="lg" block loading={busy}>
            Sign in
          </Button>
          <Button variant="ghost" block onClick={() => setResetOpen(true)}>
            Forgot password
          </Button>
        </form>
      )}

      <section className="demo-box" aria-labelledby="demo-h">
        <h2 id="demo-h">Try the demo</h2>
        <p>Sample data only. Both accounts use the password {DEMO_PASSWORD}.</p>
        <div className="demo-actions">
          <Button variant="secondary" onClick={() => fillDemo('maya@cinch.test')}>
            Caregiver
          </Button>
          <Button variant="secondary" onClick={() => fillDemo('admin@cinch.test')}>
            Office admin
          </Button>
        </div>
      </section>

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
                const r = await requestPasswordReset(email)
                setResetSent(r.sentTo)
                setBusy(false)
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
