export interface Coords {
  lat: number
  lng: number
}

/** Great-circle distance in feet. */
export function distanceFt(a: Coords, b: Coords) {
  const R = 20_902_231 // earth radius in feet
  const toRad = (x: number) => (x * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}

export function fmtDistance(ft: number) {
  if (ft < 1000) return `${Math.round(ft / 10) * 10} ft`
  const mi = ft / 5280
  return `${mi < 10 ? mi.toFixed(1) : Math.round(mi).toLocaleString('en-US')} mi`
}

export type GeoResult =
  | { ok: true; coords: Coords; accuracyFt: number }
  | { ok: false; reason: 'denied' | 'unavailable' | 'timeout' }

/**
 * Read the device position. With `simulateAt`, returns a point a short walk
 * from that spot so the demo works away from the seeded addresses.
 */
export function getPosition(simulateAt?: Coords): Promise<GeoResult> {
  if (simulateAt) {
    const jitter = () => (Math.random() - 0.5) * 0.0006
    return new Promise((r) =>
      setTimeout(() => r({ ok: true, coords: { lat: simulateAt.lat + jitter(), lng: simulateAt.lng + jitter() }, accuracyFt: 30 }), 700),
    )
  }
  if (!('geolocation' in navigator)) return Promise.resolve({ ok: false, reason: 'unavailable' })
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ ok: true, coords: { lat: p.coords.latitude, lng: p.coords.longitude }, accuracyFt: p.coords.accuracy * 3.28084 }),
      (err) => resolve({ ok: false, reason: err.code === err.PERMISSION_DENIED ? 'denied' : err.code === err.TIMEOUT ? 'timeout' : 'unavailable' }),
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 30_000 },
    )
  })
}

export function directionsUrl(address: string) {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`
}
