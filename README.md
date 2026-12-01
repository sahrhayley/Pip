# Pip

A family chore and reward app. React, Vite, TypeScript, Tailwind and Supabase. No Next.js.

## Local preview
Use Node.js 22.12+ (or a compatible newer LTS). Run `npm install` then `npm run dev`.

Copy .env.example to .env.local for Supabase configuration. Never commit service-role keys or family information.

## Status
Initial UI scaffold only. Emoji selection and navigation are local preview interactions, not persisted accounts. Database, authorization, chore management, rewards and PWA installation are pending.

## Product requirements
- Parent-only settings and reward currencies (money or custom token), picture uploads, chore scheduling and assignment, approvals, balance adjustment and prize management.
- Separate child profiles, picture-based login with server-side verification and rate limits, persistent sessions, customizable profile emoji.
- Picture-first chores and goals, available and lifetime earnings, atomic reward transactions with duplicate prevention.
- Future mini-games / optional Three.js.
- Public source must not contain children's personal data or secrets.
- Work on main; keep design flexible pending reference dashboards.
