import { useCallback, useEffect, useId, useState } from 'react'
import { CheckCircle, GpsSlash, NavigationArrow } from '@phosphor-icons/react'
import { distanceFt, fmtDistance, getPosition } from '../lib/geo'
import type { GeoResult } from '../lib/geo'
import { CLOCK_REASONS } from '../lib/shifts'
import { useDb, useSettings } from '../lib/store'
import type { Client, Punch } from '../lib/types'
import { FieldError } from './ui'

export type CheckState =
  | { phase: 'locating' }
  | { phase: 'done'; geo: GeoResult; distance: number | null; inside: boolean }

/** Reads GPS against the client's address and decides whether a reason is needed. */
export function useLocationCheck(client: Client, active: boolean) {
  const { simulateGps } = useSettings()
  const geofence = useDb((db) => db.agency.geofenceFt)
  const [state, setState] = useState<CheckState>({ phase: 'locating' })

  const run = useCallback(async () => {
    setState({ phase: 'locating' })
    const geo = await getPosition(simulateGps ? { lat: client.lat, lng: client.lng } : undefined)
    const distance = geo.ok ? distanceFt(geo.coords, client) : null
    setState({ phase: 'done', geo, distance, inside: distance !== null && distance <= geofence })
  }, [simulateGps, client, geofence])

  useEffect(() => {
    if (active) void run()
  }, [active, run])

  const punch = (reason: string): Punch => {
    const now = new Date().toISOString()
    if (state.phase !== 'done' || !state.geo.ok) return { at: now, lat: null, lng: null, distanceFt: null, reason }
    return { at: now, lat: state.geo.coords.lat, lng: state.geo.coords.lng, distanceFt: Math.round(state.distance!), reason: state.inside ? '' : reason }
  }

  return { state, run, punch, geofence }
}

export function LocationPanel({
  client,
  check,
  reason,
  setReason,
  error,
  verb,
}: {
  client: Client
  check: ReturnType<typeof useLocationCheck>
  reason: string
  setReason: (r: string) => void
  error?: string | null
  verb: 'in' | 'out'
}) {
  const id = useId()
  const { state, run, geofence } = check

  if (state.phase === 'locating') {
    return (
      <div className="locate" role="status">
        <span className="locate-icon">
          <span className="spinner" aria-hidden="true" />
        </span>
        <div className="locate-text">
          <strong>Finding your location…</strong>
          <span>Checking that you’re at {client.address}</span>
        </div>
      </div>
    )
  }

  const { geo, distance, inside } = state
  return (
    <>
      {inside ? (
        <div className="locate" role="status">
          <span className="locate-icon tone-ok">
            <CheckCircle size={24} weight="fill" aria-hidden="true" />
          </span>
          <div className="locate-text">
            <strong>You’re at {client.firstName}’s home</strong>
            <span className="num">
              {fmtDistance(distance!)} from {client.address}
            </span>
          </div>
        </div>
      ) : (
        <div className="locate" role="status">
          <span className="locate-icon tone-warn">
            {geo.ok ? <NavigationArrow size={24} weight="fill" aria-hidden="true" /> : <GpsSlash size={24} weight="fill" aria-hidden="true" />}
          </span>
          <div className="locate-text">
            <strong>
              {geo.ok
                ? `You’re ${fmtDistance(distance!)} from ${client.firstName}’s home`
                : geo.reason === 'denied'
                  ? 'Location is off for Wellbeing'
                  : 'Couldn’t find your location'}
            </strong>
            <span>
              {geo.ok
                ? `Clocking ${verb} at the address works within ${fmtDistance(geofence)}. You can still clock ${verb} here with a reason.`
                : geo.reason === 'denied'
                  ? `Turn on location for Wellbeing in your phone’s settings, or clock ${verb} with a reason.`
                  : `Move near a window and check again, or clock ${verb} with a reason.`}
            </span>
            <button className="link-btn" onClick={run}>
              Check again
            </button>
          </div>
        </div>
      )}
      {!inside && (
        <div className="field locate-reason">
          <label className="label" htmlFor={id}>
            Reason for clocking {verb} here
          </label>
          <select
            id={id}
            className="select"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            aria-invalid={!!error}
            aria-describedby={error ? `${id}-err` : undefined}
          >
            <option value="">Choose a reason</option>
            {CLOCK_REASONS.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
          <FieldError id={`${id}-err`}>{error}</FieldError>
        </div>
      )}
    </>
  )
}
