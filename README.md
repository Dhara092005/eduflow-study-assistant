# EduFlow Study Assistant

PDF and document study workspace with passage-based Q&A, automatic notes,
quizzes, flashcards, lesson planning, account backups, and community discussions.

## Live app

https://eduflow-study-companion.vigilantbraid3.chatgpt.site

The website is public. Sign in with ChatGPT to use a private study workspace.
Documents, notes, original PDFs, settings, and progress are scoped to the signed-in
user. Community discussions are shared with other signed-in visitors.

## Build and check

Requires Node.js 24 or later. No npm dependencies are needed for the app build.

```sh
npm run build
node verify.mjs
node verify-account.mjs
node verify-community.mjs
node verify-ai.mjs
```

`npm run dev` serves the Worker locally on http://localhost:4173. Account and
community features require the hosting platform's authenticated identity headers,
D1 database, and R2 bucket; the local preview does not impersonate a signed-in user.
The verification scripts use an isolated in-memory SQLite database and mock bucket.

## Deployment

The app is hosted through ChatGPT Sites on Cloudflare Workers.
`.openai/hosting.json` identifies the Site and requests `DB` (D1) and `BUCKET` (R2).
The build produces `dist/server/index.js`. Ordered schema migrations are in `drizzle/`;
Sites applies them during deployment. A new Sites project must use its own project ID.
Use the Sites publishing workflow to push source, package the build, and deploy it.

## Project files

- `index.html`: interface and local study generators
- `local-qa.js`: document passage retrieval and answers
- `workspace.js`: resources, lesson planner, and community interface
- `account-sync.js`: account synchronization, file backups, and recovery
- `worker/`: authenticated account and community HTTP handlers
- `output/pdf/`: built-in sample PDFs, page previews, and sample metadata
- `scripts/`: sample PDF generation utilities
- `drizzle/`: database schema migrations

The study tools require no OpenAI API credits. The legacy paid AI route is disabled.
PDF text extraction loads PDF.js from its CDN; scanned documents need OCR first.

## Data and credentials

Runtime user uploads and account records belong in private D1/R2 storage, not Git.
`.env.local`, temporary files, downloaded textbooks, and deployment archives are
ignored. Built-in sample PDFs and previews are included so the build is reproducible.
Never add API keys or source repository write credentials to this repository.
