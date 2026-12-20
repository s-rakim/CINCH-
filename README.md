# Wellbeing Assistance and Care

A mobile app for home care teams, called Wellbeing for short on the phone. Caregivers see their week, get to the client's door, clock in, log each task, and clock out with mileage, notes, a change-in-condition check and the client's signature. The office side schedules shifts, posts open shifts, fixes missed punches and approves time off.

Everything runs on the phone. Data lives in local storage behind a small API layer (`src/lib/api.ts`) that validates like a server would, so pointing the app at a real backend means swapping that one file.

## Try it

```bash
npm install
npm run dev
```

Open the printed URL on a phone-sized window. The sign-in screen has two demo accounts:

| Account | Email | Password |
| --- | --- | --- |
| Caregiver | maya@wellbeing.test | demo1234 |
| Office admin | admin@wellbeing.test | demo1234 |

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

The pictures on the tour are crops of the real screens. After changing a screen they show, run `npm run build && node scripts/tutorial-shots.mjs` and build again.

## Stack

React, TypeScript, Vite, React Router, Phosphor icons, Atkinson Hyperlegible Next, Capacitor. No UI kit: the design tokens are in `src/styles.css`.

## Design notes

Built for home care aides checking their phone at a client's door, often in daylight, sometimes with gloves on. So the screens are plain lists on white, one wine accent for the thing to do next, and big touch targets. Navigation is a Material 3 bottom bar. Every text color was checked against its background in both themes (4.5:1 or better). The one flourish is the clock-in and clock-out stamp on a visit's time record, drawn like a punch on a paper time card.
