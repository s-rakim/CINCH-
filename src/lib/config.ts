/**
 * Where the app gets its data.
 *
 * With no server set, the app runs on the phone alone with sample data
 * (demo mode). A server can be built in with VITE_API_URL, or picked on the
 * sign-in screen, which wins over the built-in one. "same-origin" means the
 * server that served this page.
 */
const SERVER_KEY = 'wellbeing.server'

function read(): string | null {
  let saved: string | null = null
  try {
    saved = localStorage.getItem(SERVER_KEY)
  } catch {
    /* storage blocked */
  }
  if (saved === 'demo') return null
  const raw = saved || (import.meta.env.VITE_API_URL as string | undefined) || ''
  if (!raw) return null
  if (raw === 'same-origin') return typeof location !== 'undefined' ? location.origin : null
  return raw.replace(/\/+$/, '')
}

/** Fixed for the life of the page. Changing it reloads the app. */
export const SERVER = read()
export const isRemote = SERVER !== null

/** Save a server address, or null for demo mode on this phone, then restart. */
export function chooseServer(url: string | null) {
  try {
    localStorage.setItem(SERVER_KEY, url ?? 'demo')
  } catch {
    /* storage blocked */
  }
  location.reload()
}

/** Turn what someone typed into a base URL, or null if it can't be one. */
export function normalizeServer(input: string): string | null {
  let v = input.trim()
  if (!v) return null
  if (!/^https?:\/\//i.test(v)) v = (/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(v) ? 'http://' : 'https://') + v
  try {
    const u = new URL(v)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
    return `${u.protocol}//${u.host}${u.pathname.replace(/\/+$/, '')}`
  } catch {
    return null
  }
}

export function hostOf(url: string) {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}
