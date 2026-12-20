import { useEffect, useState } from 'react'
import { WifiSlash } from '@phosphor-icons/react'
import { hostOf, isRemote, SERVER } from '../lib/config'
import { describeEvent } from '../lib/liveEvents'
import { connect, onLiveEvent, signOut, useLink } from '../lib/remote'
import { getDb, getSessionUserId } from '../lib/store'
import { Button, Spinner, useToast } from './ui'
import { LogoMark } from './Logo'

/** Toasts for what other people just did that concerns you. */
export function LiveEvents() {
  const toast = useToast()
  useEffect(
    () =>
      onLiveEvent((e) => {
        const db = getDb()
        const me = db.users.find((u) => u.id === getSessionUserId())
        if (!me) return
        const text = describeEvent(e, db, me)
        if (text) toast(text)
      }),
    [toast],
  )
  return null
}

/** A quiet bar while the live connection is down. Waits a moment so brief blips don't flash it. */
export function LinkBar() {
  const link = useLink()
  const [show, setShow] = useState(false)
  useEffect(() => {
    if (link !== 'offline') {
      setShow(false)
      return
    }
    const t = setTimeout(() => setShow(true), 2000)
    return () => clearTimeout(t)
  }, [link])
  if (!isRemote || !show) return null
  return (
    <div className="linkbar" role="status">
      <WifiSlash size={18} aria-hidden="true" />
      <span>Offline. Showing what was saved last. Reconnecting…</span>
    </div>
  )
}

/** Signed in on this phone, but nothing synced yet: wait for the server instead of showing sign-in. */
export function Connecting() {
  const link = useLink()
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 6000)
    return () => clearTimeout(t)
  }, [])
  const stuck = slow && link !== 'live'
  return (
    <main className="splash">
      <LogoMark size={48} />
      {stuck ? (
        <>
          <p className="splash-title">Can’t reach {SERVER ? hostOf(SERVER) : 'the server'}</p>
          <p className="splash-text">Check your signal. The app keeps trying on its own.</p>
          <div className="splash-actions">
            <Button onClick={() => connect()}>Try again</Button>
            <Button variant="text" onClick={() => void signOut()}>
              Sign out
            </Button>
          </div>
        </>
      ) : (
        <p className="splash-text" aria-live="polite">
          <Spinner /> Getting your schedule
        </p>
      )}
    </main>
  )
}
