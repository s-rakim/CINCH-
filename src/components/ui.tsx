import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertCircle, ArrowLeft, Menu, X } from 'lucide-react'
import { STATUS_META } from '../lib/shifts'
import type { ShiftStatus } from '../lib/types'

// ── Button ──────────────────────────────────────────────────────────────

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  size?: 'md' | 'lg'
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
      className={`btn btn-${variant} ${size === 'lg' ? 'btn-lg' : ''} ${block ? 'btn-block' : ''} ${className}`}
    >
      <span className="btn-label" style={{ display: 'contents' }}>
        {children}
      </span>
      {loading && <span className="spinner" aria-hidden="true" />}
    </button>
  )
}

// ── App bar ─────────────────────────────────────────────────────────────

export const MenuContext = createContext<() => void>(() => {})

export function AppBar({
  title,
  sub,
  back,
  actions,
}: {
  title: ReactNode
  sub?: ReactNode
  back?: string | true
  actions?: ReactNode
}) {
  const openMenu = useContext(MenuContext)
  const navigate = useNavigate()
  const goBack = () => {
    if (typeof back === 'string') navigate(back)
    else if (window.history.length > 1) navigate(-1)
    else navigate('/')
  }
  return (
    <header className="appbar">
      {back ? (
        <button className="icon-btn" onClick={goBack} aria-label="Back">
          <ArrowLeft size={24} />
        </button>
      ) : (
        <button className="icon-btn" onClick={openMenu} aria-label="Open menu">
          <Menu size={24} />
        </button>
      )}
      <h1>
        {title}
        {sub && <span className="sub">{sub}</span>}
      </h1>
      {actions}
    </header>
  )
}

// ── Status ──────────────────────────────────────────────────────────────

export function StatusBadge({ status, pill, label }: { status: ShiftStatus; pill?: boolean; label?: string }) {
  const meta = STATUS_META[status]
  return <span className={`badge tone-${meta.tone} ${pill ? 'pill' : ''}`}>{label ?? meta.label}</span>
}

// ── Avatar ──────────────────────────────────────────────────────────────

function hash(s: string) {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return Math.abs(h)
}

/** Six muted tones, defined per theme in screens.css as .av-0 … .av-5. */
export function Avatar({ first, last, seed, size }: { first: string; last: string; seed: string; size?: 'sm' | 'lg' }) {
  return (
    <span className={`avatar av-${hash(seed) % 6} ${size ?? ''}`} aria-hidden="true">
      {(first[0] ?? '') + (last[0] ?? '')}
    </span>
  )
}

// ── Sheet (bottom sheet on a native <dialog>) ───────────────────────────

export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
  dismissable = true,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  footer?: ReactNode
  dismissable?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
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
        <button className="icon-btn on-paper" onClick={onClose} aria-label="Close" style={{ color: 'var(--ink-2)' }}>
          <X size={22} />
        </button>
      </div>
      <div className="sheet-body">{children}</div>
      {footer && <div className="sheet-foot">{footer}</div>}
    </dialog>
  )
}

// ── Toasts ──────────────────────────────────────────────────────────────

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

export function Empty({ icon, title, children, action }: { icon: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <div className="glyph" aria-hidden="true">
        {icon}
      </div>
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
      <AlertCircle size={16} aria-hidden="true" />
      <span>{children}</span>
    </p>
  )
}

export function Spinner() {
  return <span className="spinner" aria-hidden="true" />
}
