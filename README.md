# Smart Study Material AI

A full-stack web application for school and college students that turns uploaded syllabus PDFs into AI-generated important topics, priority-ordered study guides, expected exam questions, quizzes, flashcards, and syllabus-aware chat tutoring using the **Google Gemini API** — with real user accounts and persistent SQLite storage.

## Tech Stack

- **Frontend:** React 19, Vite, TanStack Start/Router, TypeScript, Tailwind CSS v4, shadcn/ui, Recharts
- **Backend:** Node.js, Express (`server/`), SQLite (`node:sqlite`), `bcryptjs`, `jsonwebtoken`, `cookie-parser`, `express-rate-limit`, Multer, `pdf-parse`, Zod, `@google/genai`

## Prerequisites (Windows)

- **Node.js 22.5+** (recommended **Node.js 24+** / **26+**, includes `npm` and built-in `node:sqlite` — **no Python, C++, or extra build tools required**) — download from [nodejs.org](https://nodejs.org/)
- A **Google Gemini API key** — create one in [Google AI Studio](https://aistudio.google.com/apikey)

> **PowerShell tip:** If Windows PowerShell blocks `npm` with a script execution policy error, either use `npm.cmd` (for example `npm.cmd install` and `npm.cmd run dev`) or run the commands in **Command Prompt (cmd)**.

## Setup Steps (Windows)

### 1. Open the project folder

```powershell
cd C:\Users\<your-name>\Documents\studymate-ai
```

### 2. Install dependencies

```powershell
npm.cmd install
```

### 3. Create your `.env` file

Copy `.env.example` to `.env`:

```powershell
Copy-Item .env.example .env
```

Generate a strong `JWT_SECRET`:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Open `.env` in a text editor and configure your variables:

```env
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=
GEMINI_FALLBACK_MODEL=gemini-3.5-flash
GROQ_API_KEY=
GROQ_MODEL=
OLLAMA_MODEL=
PORT=3001
JWT_SECRET=your_generated_random_secret_here
```

- **`GEMINI_API_KEY`** *(required for AI generation & Gemini chat)*: Paste your key from Google AI Studio. **Never commit `.env`** (already listed in `.gitignore`). Study material, quiz, and flashcard generation always use Gemini.
- **`GEMINI_MODEL`** *(optional)*: Leave blank to use the default main model (`gemini-2.5-flash`), or specify another valid Gemini model name.
- **`GEMINI_FALLBACK_MODEL`** *(optional)*: Backup Gemini model tried once if all retries fail on the main model (defaults to `gemini-3.5-flash`). Set it to an empty value to disable fallback.
- **`GROQ_API_KEY`** *(optional, for AI Chat only)*: API key from [Groq Console](https://console.groq.com/keys) to enable **Groq (fast)** in AI Chat.
- **`GROQ_MODEL`** *(optional, for AI Chat only)*: Groq model name (defaults to `llama-3.1-8b-instant`).
- **`OLLAMA_MODEL`** *(optional, for AI Chat only)*: Local model name pulled in Ollama on this computer at `http://localhost:11434` (defaults to `llama3.2`).
- **`PORT`** *(optional)*: Backend server port. Defaults to `3001` (matching the Vite `/api` proxy).
- **`JWT_SECRET`** *(required for persistent sessions)*: Strong random string used to sign JWT login cookies. In production it is required; in local development if left blank, a temporary secret is generated per restart and sessions reset when the server restarts.

### 4. Start the app (Frontend + Backend together)

```powershell
npm.cmd run dev
```

This starts both servers concurrently:
- **Backend API:** `http://localhost:3001` (creates `data/studymate.db` automatically on first run)
- **Frontend (Vite):** the local URL printed in the terminal (typically `http://localhost:5173` or `http://localhost:8080`)

Requests from the frontend to `/api/*` are automatically proxied to the Express backend on port `3001`.

### 5. Use the app

1. Open the frontend URL in your browser.
2. Click **Create account** to sign up with your email and a strong password (8+ characters with at least one letter and one number), or **Log in** with an existing account.
3. Complete **Personal Details** once (name, date of birth, student yes/no, school or college, institution name). Subsequent logins skip straight to the Dashboard.
4. On **Dashboard**, add a subject to open its **Subject** page.
5. On the **Subject** page, upload your **Syllabus** (1 PDF), **Notes** (many PDFs via the `+` button), and/or **Textbook** (1 PDF) — all text-based PDFs, max 10 MB each — and click **Generate Study Material**:
   - Each uploaded file is clearly tagged **New** or **Generated**.
   - **Per-file storage & instant reuse:** Important topics, study guide, expected questions, quiz, and flashcards are stored separately for each uploaded file in SQLite. Selecting an already-generated file displays its saved material immediately with no new AI call.
   - **Incremental generation:** Clicking **Generate Study Material** generates **only** for files still marked **New**, then merges them into the subject's **All files (Combined)** view without duplicate topics. Already-generated files are never regenerated. If nothing is new, the app tells you that everything is already generated.
   - **Delete sync:** Deleting a file removes its material from the combined view (while keeping material from remaining generated files).
6. Everything is automatically saved to SQLite per user:
   - **My Subjects** — click any saved subject to open it right away without re-uploading PDFs, or delete it
   - **Important Topics** — priority-tagged topics with reasons and key points (viewable per file or combined)
   - **Study Guide** — topics ordered High → Medium → Low with study tips, **2 short multiple-choice check questions per topic**, and an **automatic Completed status checkbox** (not manually clickable). Old subjects without check questions generate them the first time you open the topic quiz and cache them permanently. Answering at least **1 question correctly** marks the topic Completed automatically, saves it per user, shows **"Topic completed"**, and updates the Study Guide progress bar, Dashboard, and Progress page.
   - **Previous Year Papers** — uploaded past paper PDFs alongside AI-generated expected exam questions
   - **AI Chat** — saved chat history per subject (grounded in your uploaded syllabus, or general academic questions) with a provider dropdown (**Gemini**, **Groq (fast)**, or **Ollama (on this computer)**), saved AI choice, provider label under each answer, and a copy button
   - **Quiz** — saved multiple-choice questions and attempt history with per-topic accuracy tracking
   - **Flashcards** — saved flip cards for quick revision
   - **Progress** — real topics completed, quiz score history, and weak topics (< 70% accuracy)
7. Use the account menu in the top-right corner to **Edit details** or **Log out**.

## Database

SQLite is stored locally at `data/studymate.db` using Node's built-in `node:sqlite` module (`WAL` mode + foreign keys enabled). The `data/` folder and `*.db*` files are excluded from Git via `.gitignore`.

Stored tables (all scoped by `user_id`):
- `users` — email and bcrypt password hash
- `profiles` — personal details
- `subjects` — combined syllabus text, exam countdown date, and merged topics, study guide, expected questions, quiz, and flashcards
- `subject_files` — uploaded Syllabus, Notes, and Textbook PDFs plus per-file `is_generated` status and separately stored topics, study guide, expected questions, quiz, and flashcards
- `completed_topics` — per-user study guide topic completions (automatically awarded when answering a topic check question correctly)
- `quiz_attempts` — quiz scores and per-topic answer breakdown for weak topic tracking
- `chats` — AI chat conversations per subject
- `papers` — uploaded previous year question papers

## API Endpoints

### Public
| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Basic liveness check (`aiConfigured` and `model` only returned when authenticated) |
| `POST` | `/api/auth/signup` | Create account (email + strong password), set httpOnly JWT cookie (rate-limited) |
| `POST` | `/api/auth/login` | Log in, verify bcrypt hash, set httpOnly JWT cookie (rate-limited) |
| `POST` | `/api/auth/logout` | Clear session cookie |

### Protected (require valid httpOnly JWT cookie)
| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/auth/me` | Current user, `profileCompleted`, and AI config status |
| `GET` | `/api/bootstrap` | Load all saved data for the authenticated user |
| `GET` / `PUT` | `/api/profile` | Read or save profile details |
| `GET` / `POST` | `/api/subjects` | List or create saved subjects |
| `GET` / `PATCH` / `DELETE` | `/api/subjects/:id` | Read, update (e.g. quiz/flashcards/exam days), or delete a subject |
| `GET` / `POST` | `/api/subjects/:id/files` | List or upload Syllabus, Notes (multiple), or Textbook PDFs for a subject |
| `GET` | `/api/subjects/:id/files/:fileId/material` | Load saved study material for a single file (no AI call) |
| `PATCH` / `DELETE` | `/api/subjects/:id/files/:fileId` | Update a file's saved quiz/flashcards or delete a file (and rebuild combined view) |
| `POST` | `/api/subjects/:id/generate` | Generate material ONLY for `New` files, store per file, and merge without duplicates (rate-limited) |
| `POST` | `/api/subjects/:id/topics/:topicId/questions` | Lazily generate and cache 2 short MCQs for an old topic with none (rate-limited) |
| `POST` | `/api/subjects/:id/topics/:topicId/answer` | Verify a topic check-question answer server-side and auto-complete the topic if correct |
| `PUT` | `/api/subjects/:id/completed` | Disabled (`403`) — topics are completed automatically via check questions |
| `POST` | `/api/subjects/:id/quiz-attempts` | Save quiz score and per-topic accuracy |
| `GET` / `POST` | `/api/chats` | List or create chats (scoped per subject) |
| `PATCH` / `DELETE` | `/api/chats/:id` | Update or delete a chat |
| `POST` | `/api/chats/:id/messages` | Append a message to a chat |
| `GET` / `POST` | `/api/papers` | List or save uploaded question papers |
| `DELETE` | `/api/papers/:id` | Delete a saved question paper |
| `POST` | `/api/upload` | Upload a PDF (max 10 MB), validate type & header, extract readable text |
| `POST` | `/api/analyze` | Analyze syllabus text with Gemini — automatically chunks large PDFs (~12,000 chars), merges & deduplicates topics, orders High → Medium → Low, retries, and falls back (rate-limited) |
| `POST` | `/api/chat` | Syllabus-aware / general academic chat using Gemini (default), Groq, or Ollama — all server-side with shared rules, token budgeting, and friendly errors (rate-limited) |
| `POST` | `/api/quiz` | Generate quiz MCQs across the full chunked syllabus with Gemini (rate-limited) |
| `POST` | `/api/flashcards` | Generate revision flashcards across the full chunked syllabus with Gemini (rate-limited) |

## AI Reliability & Large Syllabus PDFs

- **Bad JSON retries:** If Gemini returns invalid JSON or a response missing the expected structure, `server/gemini.js` retries up to 2 more times on the main model, explicitly reminding the model to return only valid JSON.
- **Busy / rate-limit retries:** If Gemini returns an overloaded, `503`, or `429` error, the backend retries up to 2 times with increasing delays (`1s`, then `2.5s`).
- **Fallback model:** If all retries fail on `GEMINI_MODEL`, the backend tries once with `GEMINI_FALLBACK_MODEL` (`gemini-3.5-flash` in `.env.example`).
- **Chunking for big PDFs:** Instead of truncating long syllabi to 50,000 characters (or 30,000 for quizzes/flashcards), `/api/analyze`, `/api/quiz`, and `/api/flashcards` split long syllabus text into chunks of ~12,000 characters (`server/chunking.js`), process every section, and merge the results — removing duplicate topics, keeping `High` → `Medium` → `Low` priority order, assigning unique IDs, and balancing quiz questions and flashcards across the entire syllabus.
- **AI Chat provider options:** Study material, quiz, and flashcard generation always use Gemini. In AI Chat, you can switch between **Gemini** (default), **Groq (fast)** (calls `https://api.groq.com/openai/v1/chat/completions` server-side with the most relevant syllabus excerpts and recent messages budgeted to ~4,000 input tokens and capped reply length), and **Ollama (on this computer)** (calls `http://localhost:11434/api/chat` server-side with `num_ctx: 8192` and trimmed syllabus context). All three follow the same syllabus and academic-only rules, remember your selected AI, and show friendly messages suggesting another AI if one is not configured, not running, or at its limit.
- **Friendly errors & progress messages:** Raw technical errors are never shown to students. If retries and fallback all fail, the app shows `"The AI is busy right now. Please try again in a minute."`. While generating on the Dashboard, students see step-by-step progress messages (starting with `"Reading your syllabus..."`).

## Available Scripts

- `npm.cmd run dev` — start both frontend and backend together
- `npm.cmd run dev:frontend` — start only the Vite frontend
- `npm.cmd run dev:backend` — start only the Express backend with `--watch`
- `npm.cmd run start:backend` — start the Express backend without watch mode
- `npm.cmd run build` — create a production build of the frontend
- `npm.cmd test` — run unit tests with Vitest

## Security Notes

- Passwords are hashed with **bcrypt** (12 rounds) — plain passwords are never stored or logged.
- Auth tokens are signed **HS256 JWTs** stored in `httpOnly`, `SameSite=Lax` cookies (`Secure` in production).
- `JWT_SECRET`, `GEMINI_API_KEY`, and `GROQ_API_KEY` are read only on the backend from environment variables and are never sent to the browser or logged.
- All `/api` routes except sign-up, login, logout, and basic health check require authentication.
- Every database query is strictly scoped to the authenticated user's ID so users can never view or modify another user's data.
- Login/sign-up endpoints and AI endpoints are rate-limited (`express-rate-limit`).
- All request bodies are validated with Zod schemas and size-limited; responses include `Cache-Control: no-store`.
- Uploads are restricted to PDF files under 10 MB and verified by extension, MIME type, and `%PDF-` header bytes.
- `.env`, `data/`, and `*.db*` files are excluded from Git via `.gitignore`.
