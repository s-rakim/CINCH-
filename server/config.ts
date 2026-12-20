import { fileURLToPath } from 'node:url'
import path from 'node:path'

const here = path.dirname(fileURLToPath(import.meta.url))
const env = process.env

const flag = (v: string | undefined, fallback: boolean) => (v === undefined || v === '' ? fallback : /^(1|true|yes|on)$/i.test(v))

export const config = {
  port: Number(env.PORT ?? 8080),
  databaseUrl: env.DATABASE_URL ?? 'postgres://wellbeing:wellbeing@localhost:5432/wellbeing',
  /** Fill an empty database with the sample agency, and allow resetting it. */
  demo: flag(env.SEED_DEMO, true),
  agencyName: env.AGENCY_NAME ?? 'Harbor Lane Home Care',
  /** First office account for a real (non-demo) install. */
  adminEmail: env.ADMIN_EMAIL?.trim().toLowerCase() ?? '',
  adminPassword: env.ADMIN_PASSWORD ?? '',
  /** Comma-separated origins allowed to call the API, or * for any. Tokens are sent as headers, never cookies. */
  corsOrigins: (env.CORS_ORIGINS ?? '*').split(',').map((s) => s.trim()).filter(Boolean),
  /** The built web app to serve at /. */
  webDir: path.resolve(here, env.WEB_DIR ?? '../dist'),
  sessionDays: Number(env.SESSION_DAYS ?? 30),
  trustProxy: flag(env.TRUST_PROXY, false),
}
