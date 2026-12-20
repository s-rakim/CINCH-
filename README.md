# Wellbeing Assistance and Care

A mobile app for home care teams, called Wellbeing for short on the phone. Caregivers see their week, get to the client's door, clock in, log each task, and clock out with mileage, notes, a change-in-condition check and the client's signature. The office side schedules shifts, posts open shifts, fixes missed punches and approves time off. Clients and their families follow visits as they happen: who's coming, when they arrived, and what got done.

The app runs two ways:

- **On the phone alone**, with sample data in local storage. Good for trying it.
- **Against the live backend** in `server/`: Node, Postgres and a WebSocket that pushes every change to the caregiver, the office and the family the moment it happens. One `docker compose up` runs it.

Both use the same rules. Every change the app can make lives once in `src/lib/actions.ts`, and the phone and the server both run that file.

## Try it

```bash
npm install
npm run dev
```

Open the printed URL on a phone-sized window. The sign-in screen has three demo accounts:

| Account | Email | Password |
| --- | --- | --- |
| Caregiver | maya@wellbeing.test | demo1234 |
| Office admin | admin@wellbeing.test | demo1234 |
| Family (Eleanor Pruitt's daughter) | carol@wellbeing.test | demo1234 |

The sample schedule is built around today's date, so there's always a visit about to start, one waiting for confirmation, and one from yesterday that was never clocked out.

Clock-in checks your real GPS against the client's address (500 ft by default). Since you're probably not in Ohio, either pick a reason when it asks, or turn on **Profile and settings → Pretend I'm at the client's home**. **Reset demo data** on the same screen puts everything back.

## What's in it

**Caregiver**
- Schedule: week strip, agenda for the week with today's next visit opened in place (one tap to clock in), month view, banners for missed clock-outs and visits that need confirming
- Visit details: address with directions and call, office notes, entry instructions, time record with stamped clock-in and clock-out, task list
- Clock in: GPS check against the client's address, with a reason when you're outside the geofence or GPS is off
- Tasks: done or not done, with a required reason for not done
- Clock out: task check, mileage, comments, change in condition, optional photo, client signature, location check
- Care plan, clients, client calendars, open shifts (request or withdraw, blocked if it overlaps your own visit), hours wanted and time off, training courses, a four-step tour
- Light and dark themes

**Office**
- Schedule by client or caregiver, week by week, with status and office filters and a "needs attention" shortcut
- Add or edit shifts: caregiver confirmation, all-day live-in, overnight, repeats daily, weekly or every other week, bill and pay rates, double-booking check
- Assign open shifts from requests, cancel, restore, post as open, add missing clock-in or clock-out times
- Approve or decline time off, with a warning when visits fall in the window

**Client and family**
- Visits: the visit happening now ("Maya is with Eleanor now"), with task progress that fills in as the caregiver works, then what's coming up and what happened recently
- Each visit: arrival and departure stamps, what got done and anything that wasn't, the caregiver's note, a button to call the office
- Care team and care plan
- Sees only their own client's visits and first names, never rates, other clients or staff contact details

## Live backend

```bash
cp .env.example .env    # optional: change passwords, agency name, time zone
docker compose up -d
```

That starts Postgres and the API on port 8080. Open http://localhost:8080 for the web app, already pointed at the server. On an empty database the server adds the sample agency (`SEED_DEMO=true`). For a real install, set `SEED_DEMO=false` with `ADMIN_EMAIL` and `ADMIN_PASSWORD`, and it creates just that office account.

**How it works.** Phones send changes as HTTPS requests to `/api/actions/<name>`. The server checks who's asking, runs the action, saves it to Postgres in one transaction, then works out what each connected person is allowed to see and sends them only the entries that changed over `/ws`. A family phone gets the visit update; a caregiver at another client gets nothing. Clock-in and clock-out times come from the server clock, so a wrong phone clock can't change paid hours. Passwords are hashed with scrypt, sign-in tokens are stored hashed, and sign-in is rate limited.

Tables are plain JSON documents with the useful fields pulled out and indexed, so the office can query with SQL:

```sql
select starts_at, status, caregiver_id from shifts where client_id = 'c_eleanor' order by starts_at;
```

**Connecting the phone app.** On the sign-in screen, tap **Change** next to "Sample data on this phone" and enter the server address, such as `192.168.1.20:8080` on your Wi-Fi. To ship the app already pointed at your server, set the `API_URL` repository variable (or `VITE_API_URL` for a local build). Use HTTPS for anything beyond your own network: put the server behind a reverse proxy with a certificate and set `TRUST_PROXY=true`.

**Without Docker:** `cd server && npm install && DATABASE_URL=postgres://… npm start` (Node 22.18 or newer runs the TypeScript directly).

## Android

The `android/` folder is a Capacitor project with location and camera permissions already set.

```bash
npm run android   # builds, syncs and opens Android Studio
```

**From GitHub.** Every push builds an APK in GitHub Actions (`.github/workflows/android.yml`). Open the run under the Actions tab and download `wellbeing-apk-…` from Artifacts. The debug APK installs on any phone that allows installs from unknown sources. To get a signed release APK as well, add four repository secrets: `ANDROID_KEYSTORE_BASE64` (your keystore, base64 encoded), `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` and `ANDROID_KEY_PASSWORD`. Pushing a tag like `v1.0.0` also attaches the APKs to a GitHub release.

The server workflow (`.github/workflows/server.yml`) runs the backend tests against a real Postgres and publishes the image to `ghcr.io/<owner>/wellbeing-api`.

## Tests

```bash
npm test                          # unit tests for shift rules, geofence and the API layer
npx playwright install chromium   # once
npm run build && npm run e2e      # walks the caregiver and office flows in a real browser

cd server && DATABASE_URL=postgres://… npm test     # backend: roles, live updates, restarts (wipes that database)
docker compose up -d && node scripts/live-e2e.mjs http://localhost:8080   # three phones at once
```

The pictures on the tour are crops of the real screens. After changing a screen they show, run `npm run build && node scripts/tutorial-shots.mjs` and build again.

## Stack

React, TypeScript, Vite, React Router, Phosphor icons, Atkinson Hyperlegible Next, Capacitor. Server: Node 22, `pg`, `ws`, Postgres 16. No UI kit: the design tokens are in `src/styles.css`.

## Design notes

Built for home care aides checking their phone at a client's door, often in daylight, sometimes with gloves on. So the screens are plain lists on white, one wine accent for the thing to do next, and big touch targets. Navigation is a Material 3 bottom bar. Every text color was checked against its background in both themes (4.5:1 or better). The one flourish is the clock-in and clock-out stamp on a visit's time record, drawn like a punch on a paper time card.
