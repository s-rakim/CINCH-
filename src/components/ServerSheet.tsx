import { useId, useState } from 'react'
import { Check } from '@phosphor-icons/react'
import { chooseServer, normalizeServer, SERVER } from '../lib/config'
import { Button, FieldError, Sheet } from './ui'

/** Ask a server whether it's a Wellbeing backend before switching to it. */
async function probe(url: string) {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 6000)
  try {
    const r = await fetch(url + '/api/health', { signal: ctl.signal })
    const body = (await r.json()) as { name?: string }
    return r.ok && body.name === 'Wellbeing Assistance and Care'
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

/** Pick where the app's data lives: this phone (sample data) or an agency's server. */
export function ServerSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [mode, setMode] = useState<'demo' | 'server'>(SERVER ? 'server' : 'demo')
  const [address, setAddress] = useState(SERVER ?? '')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const errId = useId()

  async function save() {
    setError(null)
    if (mode === 'demo') return chooseServer(null)
    const url = normalizeServer(address)
    if (!url) return setError('Enter an address like care.youragency.com or 192.168.1.20:8080.')
    setBusy(true)
    const ok = await probe(url)
    setBusy(false)
    if (!ok) return setError('Couldn’t reach a Wellbeing server there. Check the address, and that this phone is on the same network as the server.')
    chooseServer(url)
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Where your data lives"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={busy} onClick={save}>
            {mode === 'demo' ? 'Use sample data' : 'Connect'}
          </Button>
        </>
      }
    >
      <div className="segmented" role="group" aria-label="Data source">
        <button aria-pressed={mode === 'demo'} onClick={() => setMode('demo')}>
          {mode === 'demo' && <Check size={18} weight="bold" aria-hidden="true" />}
          This phone
        </button>
        <button aria-pressed={mode === 'server'} onClick={() => setMode('server')}>
          {mode === 'server' && <Check size={18} weight="bold" aria-hidden="true" />}
          Agency server
        </button>
      </div>
      {mode === 'demo' ? (
        <p className="hint server-hint">Sample data that stays on this phone. Good for trying the app. Nothing syncs.</p>
      ) : (
        <div className="field server-hint">
          <label className="label" htmlFor="server">
            Server address
          </label>
          <input
            id="server"
            className="input"
            type="url"
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder="care.youragency.com"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void save()
            }}
            aria-invalid={!!error}
            aria-describedby={error ? errId : 'server-help'}
          />
          {error ? (
            <FieldError id={errId}>{error}</FieldError>
          ) : (
            <p className="hint" id="server-help">
              Everyone at the agency signs in to the same server, so visits update live for caregivers, the office and families.
            </p>
          )}
        </div>
      )}
    </Sheet>
  )
}
