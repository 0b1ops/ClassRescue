<<<<<<< HEAD
<<<<<<< HEAD
# ClassRescue

ClassRescue helps a college timetable coordinator respond to unexpected faculty absences or room outages in everyday language. It finds affected classes, repairs today's schedule without creating clashes, explains each change, and generates a student notice.

## Architecture

1. **Natural Language Parser (`/api/parse`)**: A server-only Next.js API route calls Groq (`openai/gpt-oss-20b`) with `GROQ_API_KEY` to convert a coordinator's message into a strict JSON disruption list (`blocks` and `question`). The API key is never exposed to the browser.
2. **Strict Code Validation (`src/lib/parser.ts`)**: Code normalizes and validates every parsed faculty name, room name, and time range (`10`–`13`). Unknown names, missing times, or ambiguous references (like `"Sir is not coming"`) ask one clarifying question, change nothing, and remember the original message.
3. **Deterministic Backtracking Solver (`src/lib/solver.ts`)**: Keeps valid existing fixes, prefers keeping the original class period while replacing only the unavailable teacher or room, offers later-period moves only after explicit coordinator approval, and marks unrepairable classes as `UNRESOLVED` with clear reasons.
4. **Independent Validator (`src/lib/validate.ts`)**: `validateTimetable()` independently rejects double-booked teachers, classes, or rooms, blocked resources, labs scheduled outside lab rooms, and unavailable assignments.

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and set your server-side Groq API key:
   ```bash
   GROQ_API_KEY=your_groq_api_key_here
   ```
3. Run tests:
   ```bash
   npm test
   ```
4. Start the development server:
   ```bash
   npm run dev
   ```

## Deploy to Vercel

1. Push this repository to GitHub (or GitLab / Bitbucket).
   > **Note:** `.env.local` is gitignored — never commit API keys to Git.
2. Open [vercel.com](https://vercel.com) and click **Add New → Project**, then import your `ClassRescue` repository.
3. Keep the framework preset as **Next.js** (default build command `npm run build`, output `.next`).
4. Expand **Environment Variables** and add:
   - **Name:** `GROQ_API_KEY`
   - **Value:** your Groq API key (`gsk_...`)
   - **Environments:** Production, Preview, and Development
5. Click **Deploy**.
6. Once deployed, verify `/api/parse` works by testing an example message such as `"Patil sir is on leave after 11"`.
=======
# Classrescue
>>>>>>> cab530454dee606706dd2e12560211e496a62154
=======
# ClassRescue
>>>>>>> 0b1ops/main
