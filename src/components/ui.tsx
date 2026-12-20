import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowLeft, CheckCircle, CircleDashed, HandPalm, Prohibit, Question, Timer, Warning, WarningCircle, X,
} from '@phosphor-icons/react'
import type { Icon } from '@phosphor-icons/react'
import { STATUS_META } from '../lib/shifts'
import type { ShiftStatus } from '../lib/types'

// ── Button ──────────────────────────────────────────────────────────────

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'text' | 'danger'
  size?: 'sm' | 'md' | 'lg'
  block?: boolean
  loading?: boolean
}

export function Button({ variant = 'primary', size = 'md', block, loading, className = '', children, disabled, ...rest }: BtnProps) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`btn btn-${variant} ${size !== 'md' ? `btn-${size}` : ''} ${block ? 'btn-block' : ''} ${className}`}
    >
      <span className="btn-label" style={{ display: 'contents' }}>
        {children}
      </span>
      {loading && <span className="spinner" aria-hidden="true" />}
    </button>
  )
}

// ── Top app bar ─────────────────────────────────────────────────────────

/** Small app bar on the surface color. Gains a hairline once the page scrolls under it. */
export function AppBar({
  title,
  sub,
  back,
  actions,
  ruled,
  flat,
}: {
  title: ReactNode
  sub?: ReactNode
  back?: string | true
  actions?: ReactNode
  ruled?: boolean
  /** Never draw the hairline, for screens with their own sticky toolbar below the bar. */
  flat?: boolean
}) {
  const navigate = useNavigate()
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 2)
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])
  const goBack = () => {
    if (typeof back === 'string') navigate(back)
    else if (window.history.state?.idx > 0) navigate(-1)
    else navigate('/')
  }
  return (
    <header className={`appbar ${back ? '' : 'no-lead'} ${scrolled && !flat ? 'is-scrolled' : ''} ${ruled ? 'is-ruled' : ''}`}>
      {back && (
        <button className="icon-btn" onClick={goBack} aria-label="Back">
          <ArrowLeft size={24} />
        </button>
      )}
      <div className="appbar-title">
        <h1>{title}</h1>
        {sub && <span className="appbar-sub">{sub}</span>}
      </div>
      {actions && <div className="appbar-actions">{actions}</div>}
    </header>
  )
}

// ── Status: icon + word in the tone color ───────────────────────────────

const STATUS_ICON: Record<ShiftStatus, Icon> = {
  scheduled: CircleDashed,
  in_progress: Timer,
  completed: CheckCircle,
  missed_clock_in: WarningCircle,
  missed_clock_out: WarningCircle,
  attention: Warning,
  open: HandPalm,
  cancelled_client: Prohibit,
  cancelled_caregiver: Prohibit,
  tentative: CircleDashed,
  pending_confirmation: Question,
}

export function Status({ status, label }: { status: ShiftStatus; label?: string }) {
  const meta = STATUS_META[status]
  const I = STATUS_ICON[status]
  return (
    <span className={`status tone-${meta.tone}`}>
      <I size={16} weight="fill" aria-hidden="true" />
      <span>{label ?? meta.label}</span>
    </span>
  )
}

// ── Bottom sheet on a native <dialog> ───────────────────────────────────

export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
  flush,
  dismissable = true,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  footer?: ReactNode
  flush?: boolean
  dismissable?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) {
      d.classList.remove('is-closing')
      d.showModal()
    }
    if (!open && d.open) {
      d.classList.add('is-closing')
      const t = window.setTimeout(() => {
        d.classList.remove('is-closing')
        d.close()
      }, 170)
      return () => window.clearTimeout(t)
    }
  }, [open])
  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault()
        if (dismissable) onClose()
      }}
      onClick={(e) => {
        if (dismissable && e.target === e.currentTarget) onClose()
      }}
    >
      <div className="sheet-grip" aria-hidden="true" />
      <div className="sheet-head">
        <h2 id={titleId}>{title}</h2>
        <button className="icon-btn" onClick={onClose} aria-label="Close">
          <X size={22} />
        </button>
      </div>
      <div className={`sheet-body ${flush ? 'is-flush' : ''}`}>{children}</div>
      {footer && <div className="sheet-foot">{footer}</div>}
    </dialog>
  )
}

// ── Snackbar ────────────────────────────────────────────────────────────

interface ToastItem {
  id: number
  message: string
  action?: { label: string; run: () => void }
}

const ToastContext = createContext<(message: string, action?: ToastItem['action']) => void>(() => {})

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const push = useCallback((message: string, action?: ToastItem['action']) => {
    const id = Date.now() + Math.random()
    setItems((xs) => [...xs.slice(-1), { id, message, action }])
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), action ? 6000 : 3200)
  }, [])
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="toast-region" role="status" aria-live="polite">
        {items.map((t) => (
          <div className="toast" key={t.id}>
            <span className="msg">{t.message}</span>
            {t.action && (
              <button
                onClick={() => {
                  t.action!.run()
                  setItems((xs) => xs.filter((x) => x.id !== t.id))
                }}
              >
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export const useToast = () => useContext(ToastContext)

// ── Empty state ─────────────────────────────────────────────────────────

export function Empty({ icon: I, title, children, action }: { icon: Icon; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <I size={32} aria-hidden="true" />
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action}
    </div>
  )
}

export function FieldError({ id, children }: { id: string; children?: ReactNode }) {
  if (!children) return null
  return (
    <p className="error-text" id={id}>
      <WarningCircle size={16} weight="fill" aria-hidden="true" />
      <span>{children}</span>
    </p>
  )
}

export function Spinner() {
  return <span className="spinner" aria-hidden="true" />
}

/** Section with a quiet heading. */
export function Section({ title, aside, children, id }: { title: ReactNode; aside?: ReactNode; children: ReactNode; id?: string }) {
  const hid = useId()
  return (
    <section className="section" aria-labelledby={id ?? hid}>
      <h2 className="section-head" id={id ?? hid}>
        <span>{title}</span>
        {aside && <span className="aside num">{aside}</span>}
      </h2>
      {children}
    </section>
  )
}
