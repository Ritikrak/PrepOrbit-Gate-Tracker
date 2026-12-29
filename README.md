# PrepOrbit

A personal GATE CSE preparation planner built with React, TypeScript, Vite, Tailwind CSS, Framer Motion, Lucide, Recharts, and optional Supabase authentication/cloud storage.

## Run locally

```sh
npm install
npm run dev
```

In local mode, your syllabus progress, concept notes, generated plan, PYQ logs, revisions, mock results, study sessions, and preferences are saved in this browser's local storage.

## Supabase setup

1. Create a Supabase project.
2. In this project folder, copy `.env.example` to `.env`. Set `VITE_SUPABASE_URL` to the Project URL and `VITE_SUPABASE_ANON_KEY` to the project's anon/public key. Never use the service-role key in a browser app.
3. Run [`supabase/schema.sql`](./supabase/schema.sql) in the Supabase SQL editor to create the user-scoped study-data table and row-level security policies.
4. In Supabase **Authentication → Providers**, enable Email. In **Authentication → URL Configuration**, add your local app URL (for example, `http://localhost:5173`) to the allowed redirect URLs; add your deployed app URL when deploying.
5. Restart `npm run dev` after saving `.env`. The app shows the email/password sign-in screen when signed out. Use **Create an account** to register; if email confirmation is enabled, confirm the email and return to sign in. To sign out, open **Settings → Account and Storage → Sign out**.

Without both Supabase environment values, the app stays in local mode and saves study data only in this browser. Live registration/login requires a configured Supabase project and a test account.

## Focus timer

Start a focus timer from the dashboard or a scheduled study session. The timer supports focus, short-break, and long-break modes, pause/resume, reset, skip, task selection, and logs completed focus intervals. Edit the current duration in the timer or customize all three intervals in Settings; durations from 1 to 180 minutes are saved with your study data. Use Space to start/pause, R to reset, and S to skip while focus mode is active. A long break is suggested after every four completed focus intervals.

## Concept notes

Open **Concept Notes** in the sidebar to write and search personal reminders for syllabus topics. Notes save with your study data; you can also open a topic's note editor from **My Syllabus**.

## Appearance

Open **Settings → Appearance** to choose light, dark, or system theme; an accent color; compact or comfortable layout; corner rounding; sidebar state; font size; and motion preferences. The navigation theme button cycles through the three themes. Appearance preferences save with the rest of your study data.

## Planner behavior and data caveats

- The syllabus topics and starting subject order come from the supplied project brief. Check the official GATE 2027 notification when it is published.
- Subject focus scores are transparent planning heuristics that adapt to completion, recorded accuracy, and due revisions. They are **not** predictions of GATE marks or an analysis of historical papers.
- The default exam date is intentionally unset. Enter the official date in Settings when confirmed.
- The daily plan uses your available hours, due revisions, incomplete topics, a daily aptitude set, low-accuracy practice, and rescheduling of up to two unfinished sessions. Study breaks are inserted between long blocks. You can edit sessions or rebuild the plan.
- Completing a topic schedules reviews after 1, 3, 7, 15, and 30 days. PYQ accuracy is based on the practice sets you log.
- Browser notifications require permission. The service worker can display push events, but remote scheduled Web Push requires a VAPID key pair and a server-side sender/subscription service, which is not configured in this client-only project.
