# PrepOrbit GATE Tracker

PrepOrbit is a modern, responsive GATE CSE study-planning dashboard built with React and TypeScript. It combines a daily study plan, syllabus tracking, spaced repetition, PYQ practice logs, mock-test results, focus timers, analytics, and optional cloud sync.

The app works immediately in browser-only mode. Supabase authentication and cloud storage can be enabled when you want account-based syncing across devices.

## Features

- **Adaptive daily planner** - Builds study sessions from your daily availability, due revisions, syllabus progress, recent accuracy, and unfinished tasks.
- **GATE CSE syllabus** - Tracks topics across Engineering Mathematics, core CSE subjects, and General Aptitude.
- **Concept notes** - Create and search personal notes for individual syllabus topics.
- **PYQ tracker** - Record exam year, subject, topic, attempts, correct answers, time spent, and flagged questions.
- **Spaced revision** - Automatically schedules follow-up reviews at 1, 3, 7, 15, and 30 days after topic completion.
- **Mock-test journal** - Save scores, accuracy, negative marks, time, subject scores, and weak topics.
- **Focus timer** - Use configurable Pomodoro, short-break, and long-break sessions with keyboard controls.
- **Preparation analytics** - View study consistency, syllabus completion, subject balance, PYQ accuracy, streaks, and mock trends.
- **Appearance controls** - Customize theme, accent, density, corners, font size, sidebar state, and reduced motion.
- **Optional Supabase sync** - Sign in with email/password and keep study data synchronized with a user-scoped Supabase table.

## Tech Stack

| Area | Technology |
| --- | --- |
| UI | React 18 |
| Language | TypeScript |
| Build tool | Vite 6 |
| Styling | Tailwind CSS 3, custom CSS |
| Animation | Framer Motion |
| Icons | Lucide React |
| Charts | Recharts |
| Authentication and database | Supabase |
| Local persistence | Browser `localStorage` |

## Screens

- Landing page
- Dashboard
- Today's Tasks
- My Syllabus
- Concept Notes
- Subject Priorities
- PYQ Tracker
- Revision Planner
- Mock Tests
- Analytics
- Settings

## Getting Started

### Prerequisites

- Node.js 18 or newer
- npm
- A modern browser

### 1. Clone the repository

```bash
git clone https://github.com/Ritikrak/PrepOrbit-Gate-Tracker.git
cd PrepOrbit-Gate-Tracker
```

### 2. Install dependencies

```bash
npm install
```

### 3. Start the development server

```bash
npm run dev
```

Open the URL printed by Vite, usually [http://localhost:5173](http://localhost:5173).

## Data Storage Modes

### Local mode

No environment variables are required. Without a Supabase configuration, PrepOrbit keeps study data in `localStorage` under:

- `gate-2027-study-plan-v1`
- `gate-2027-appearance-v1`

This is the fastest way to explore the app and use it on a single browser. Clearing site data removes the saved plan.

### Supabase mode

Create a Supabase project, then configure environment variables:

```bash
cp .env.example .env
```

On Windows PowerShell, use:

```powershell
Copy-Item .env.example .env
```

Set the values in `.env`:

```dotenv
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
```

Use the project URL and anon/public key from **Supabase Dashboard -> Project Settings -> API**. Never put a service-role key or secret in a Vite environment variable.

Then run the SQL in [`supabase/schema.sql`](./supabase/schema.sql) using the Supabase SQL Editor. The schema creates:

- `gate_study_data` for user-scoped JSON study data
- Row-level security policies so users can only access their own data
- A legacy `tasks` table for backward/task compatibility

### Enable email sign-in

1. Open **Authentication -> Providers** in Supabase.
2. Enable the Email provider.
3. Open **Authentication -> URL Configuration**.
4. Add `http://localhost:5173` to allowed redirect URLs.
5. Add your production URL after deploying.
6. Restart `npm run dev` after changing `.env`.

Use **Create an account** to register. If email confirmation is enabled, confirm the account before signing in.

## Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite development server |
| `npm run build` | Type-check and create a production build in `dist/` |
| `npm run preview` | Preview the production build locally |

## Project Structure

```text
.
├── public/
│   └── sw.js                 # Browser notification/service-worker file
├── src/
│   ├── gate/
│   │   └── model.ts          # Study types, syllabus data, defaults, planner logic
│   ├── lib/
│   │   └── supabase.ts       # Optional Supabase client
│   ├── App.tsx               # Application pages, state, and UI
│   ├── main.tsx              # React entry point
│   └── *.css                 # Page, component, and theme styles
├── supabase/
│   └── schema.sql            # Database tables and RLS policies
├── .env.example
├── vite.config.ts
└── package.json
```

## Focus Timer

The timer supports:

- Configurable focus duration
- Configurable short-break duration
- Configurable long-break duration
- Start, pause, resume, reset, and skip controls
- Automatic study-session logging
- A suggested long break after four completed focus sessions

Keyboard shortcuts are active in focus mode:

| Key | Action |
| --- | --- |
| `Space` | Start or pause |
| `R` | Reset |
| `S` | Skip |

## Browser Notifications

PrepOrbit can enable browser notifications and include a notification service worker. Notification permission must be granted from the app or browser settings.

This project is a client-side app: remote scheduled Web Push delivery is not configured. A VAPID key pair and a server-side subscription/sender service are required for push notifications delivered while the app is closed.

## Deploy on Render

PrepOrbit is a Vite single-page app, so deploy it on Render as a **Static Site**:

1. Push the project to a GitHub repository and sign in to [Render](https://render.com/).
2. Select **New + -> Static Site**, connect the repository, and choose the branch to deploy.
3. Configure the site:

   | Setting | Value |
   | --- | --- |
   | Root Directory | Leave blank (repository root) |
   | Build Command | `npm ci && npm run build` |
   | Publish Directory | `dist` |

4. If you want cloud accounts and syncing, add these under **Environment** before deploying:

   | Key | Value |
   | --- | --- |
   | `VITE_SUPABASE_URL` | Your Supabase project URL |
   | `VITE_SUPABASE_ANON_KEY` | Your Supabase anon/public key |

   These are Vite build-time variables, so trigger a new deploy after adding or changing them. Do not use a Supabase service-role key.
5. Select **Create Static Site**. When the deploy finishes, open the `onrender.com` URL shown in the Render dashboard.

The app also works without Supabase environment variables, using browser-local storage. For Supabase mode, run [`supabase/schema.sql`](./supabase/schema.sql) in your project's SQL Editor, enable the Email provider, and add your Render URL (for example, `https://your-site.onrender.com`) to **Authentication -> URL Configuration -> Redirect URLs**. If using email confirmation, configure the confirmation redirect URL there as well.

Render automatically redeploys when new commits are pushed to the connected branch. You can also deploy manually from the site's dashboard.

To build locally before deploying:

```bash
npm ci
npm run build
```

The production files are generated in `dist/`.

## Planning and Data Caveats

- Enter the official GATE exam date in Settings when it is confirmed.
- The subject-focus score is a transparent local planning heuristic based on completion, accuracy, attempts, proficiency, and due revisions.
- It is not a prediction of GATE marks or an estimate of historical paper weightage.
- PYQ analytics reflect only the question sets that you record.
- The provided syllabus is intended as a study aid. Always verify the latest official GATE CSE syllabus and notification.

## Contributing

Contributions are welcome.

1. Create a branch from `main`.
2. Make a focused, tested change.
3. Run `npm run build`.
4. Open a pull request with a clear description and verification steps.
