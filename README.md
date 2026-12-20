# Smart Study Material AI

A full-stack web application for school and college students that turns uploaded syllabus PDFs into AI-generated important topics, priority-ordered study guides, expected exam questions, quizzes, flashcards, and syllabus-aware chat tutoring using the **Google Gemini API**.

## Tech Stack

- **Frontend:** React 19, Vite, TanStack Start/Router, TypeScript, Tailwind CSS v4, shadcn/ui, Recharts
- **Backend:** Node.js, Express (`server/`), Multer, `pdf-parse`, Zod, `@google/genai`

## Prerequisites (Windows)

- **Node.js 20+** (includes `npm`) — download from [nodejs.org](https://nodejs.org/)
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

Open `.env` in a text editor and add your Gemini API key:

```env
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=
PORT=3001
```

- **`GEMINI_API_KEY`** *(required for AI features)*: Paste your key from Google AI Studio. **Never commit `.env`** (it is already listed in `.gitignore`).
- **`GEMINI_MODEL`** *(optional)*: Leave blank to use the default model (`gemini-2.5-flash`), or specify another valid Gemini model name.
- **`PORT`** *(optional)*: Backend server port. Defaults to `3001` (matching the Vite `/api` proxy).

### 4. Start the app (Frontend + Backend together)

```powershell
npm.cmd run dev
```

This starts both servers concurrently:
- **Backend API:** `http://localhost:3001`
- **Frontend (Vite):** the local URL printed in the terminal (typically `http://localhost:5173` or `http://localhost:8080`)

Requests from the frontend to `/api/*` are automatically proxied to the Express backend on port `3001`.

### 5. Use the app

1. Open the frontend URL in your browser.
2. On **Login**, enter any email and password (sample login is kept as-is for now), then complete **Personal Details**.
3. On **Dashboard**, enter your Subject Name, select Course/Degree (or Class/Board for school students), upload a **text-based PDF syllabus (max 10 MB)**, and click **Generate Study Material**.
4. Visit:
   - **Important Topics** — priority-tagged topics with reasons and key points
   - **Study Guide** — topics ordered High → Medium → Low with study tips and completion tracking
   - **Previous Year Papers** — upload past paper PDFs (view/download/remove) alongside AI-generated expected exam questions
   - **AI Chat** — ask syllabus questions (strictly grounded in your uploaded syllabus with helpful context) or general academic questions (non-academic prompts are politely declined)
   - **Quiz** — generate multiple-choice questions and see scores + explanations
   - **Flashcards** — generate interactive flip cards for quick revision
   - **Progress** — charts showing completed topics and quiz scores

## API Endpoints

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Check backend status and whether `GEMINI_API_KEY` is configured |
| `POST` | `/api/upload` | Upload a PDF (max 10 MB), validate type & header, extract readable text |
| `POST` | `/api/analyze` | Analyze syllabus text and return `topics`, priority-ordered `studyGuide`, and `expectedQuestions` |
| `POST` | `/api/chat` | Answer syllabus-scoped or general academic questions (refuses non-academic requests) |
| `POST` | `/api/quiz` | Generate multiple-choice questions from syllabus topics |
| `POST` | `/api/flashcards` | Generate revision flashcards from syllabus topics |

## Available Scripts

- `npm.cmd run dev` — start both frontend and backend together
- `npm.cmd run dev:frontend` — start only the Vite frontend
- `npm.cmd run dev:backend` — start only the Express backend with `--watch`
- `npm.cmd run start:backend` — start the Express backend without watch mode
- `npm.cmd run build` — create a production build of the frontend
- `npm.cmd test` — run unit tests with Vitest

## Security Notes

- `GEMINI_API_KEY` is read only on the backend from environment variables — it is never hardcoded, never logged, and never sent to the browser.
- All uploads are restricted to PDF files under 10 MB and verified by extension, MIME type, and `%PDF-` file header bytes.
- Request bodies are validated with Zod schemas and size-limited.
- `.env` files are excluded from Git via `.gitignore`.
