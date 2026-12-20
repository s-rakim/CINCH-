# Cinch

A mobile app for home care teams. Caregivers see their week, get to the client's door, clock in, log each task, and clock out with mileage, notes, a change-in-condition check and the client's signature. The office side schedules shifts, posts open shifts, fixes missed punches and approves time off.

Everything runs on the phone. Data lives in local storage behind a small API layer (`src/lib/api.ts`) that validates like a server would, so pointing the app at a real backend means swapping that one file.

## Try it

```bash
npm install
npm run dev
```

Open the printed URL on a phone-sized window. The sign-in screen has two demo accounts:

| Account | Email | Password |
| --- | --- | --- |
| Caregiver | maya@cinch.test | demo1234 |
| Office admin | admin@cinch.test | demo1234 |

The sample schedule is built around today's date, so there's always a visit about to start, one waiting for confirmation, and one from yesterday that was never clocked out.

Clock-in checks your real GPS against the client's address (500 ft by default). Since you're probably not in Ohio, either pick a reason when it asks, or turn on **Profile and settings → Pretend I'm at the client's home**. **Reset demo data** on the same screen puts everything back.

## What's in it

**Caregiver**
- Shifts: week strip with visit counts per day, agenda for the week, month view, banners for missed clock-outs and shifts that need confirming
- Visit details: address with directions and call, office notes, entry instructions, time card with stamped in/out punches, task list
- Clock in: GPS check against the client's address, with a reason when you're outside the geofence or GPS is off
- Tasks: done or not done, with a required reason for not done
- Clock out: task check, mileage, comments, change in condition, optional photo, client signature, location check
- Care plan, clients, client calendars, open shifts (request or withdraw, blocked if it overlaps your own visit), hours wanted and time off, training courses, tutorial
- Light and dark themes

**Office**
- Shift management by client or caregiver, week by week, with status and office filters and a "needs attention" shortcut
- Add or edit shifts: caregiver confirmation, all-day live-in, overnight, repeats daily, weekly or every other week, bill and pay rates, double-booking check
- Assign open shifts from requests, cancel, restore, post as open, add missing clock-in or clock-out times
- Approve or decline time off, with a warning when visits fall in the window

## Android

The `android/` folder is a Capacitor project with location and camera permissions already set.

```bash
npm run android   # builds, syncs and opens Android Studio
```

Run it on a device or emulator from Android Studio. You'll need Android Studio and a JDK installed.

## Tests

```bash
npm test                          # unit tests for shift rules, geofence and the API layer
npx playwright install chromium   # once
npm run build && npm run e2e      # walks the caregiver and office flows in a real browser
```

## Stack

React, TypeScript, Vite, React Router, Lucide icons, Atkinson Hyperlegible Next, Capacitor. No UI kit: the design tokens are in `src/styles.css`.
