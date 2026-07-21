# PhysioApp Desktop

Tauri + React + TypeScript + Tailwind + SQLite (Tauri SQL plugin).
This is the **vertical slice**: Patients, Sessions, and Dashboard working end-to-end.

## Prerequisites (one-time)
- Node.js
- Rust: `curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh`
- macOS build tools: `xcode-select --install`

## Run
```bash
npm install
npm run tauri dev      # first launch compiles Rust (a few minutes)
```

## Build a distributable
```bash
npm run tauri build    # produces a .dmg / .app on macOS
```

## What's inside
- `src/db/database.ts` — SQLite data layer (schema, patients, sessions, payments,
  simplified billing, dashboard). Same SQL style as the mobile app, ported to the
  Tauri SQL plugin. Past scheduled sessions auto-complete to "done"; visit counts
  reflect done sessions only.
- `src/lib/` — date & money helpers (ported from the mobile app).
- `src/screens/` — Dashboard, Patients, PatientForm, PatientProfile, SessionForm.
- `src/ui/components.tsx` — shared Card / Button / Field / StatusBadge / Avatar.

## Next features to port
Calendar, recurring courses, packages & monthly plans, payments tracker/charts,
reminders (desktop notifications), WhatsApp exercise sharing, backup/export, app lock.
The full billing engine can replace the simplified one in `database.ts` when plans
are added.
