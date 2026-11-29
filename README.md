# Jobber

Live app: https://jobber-two-hazel.vercel.app

Jobber is a web app that finds remote jobs you can actually apply to, logs them in an application tracker and drafts a tailored one-page resume and cover letter for each job. It is built for people applying from outside the US and Europe, so every job is labelled by where applicants can be based.

## What it does

1. **Finds jobs.** Saved searches pull listings from public job APIs (Himalayas, Jobicy, Remotive, Remote OK and Arbeitnow) and from company boards on Greenhouse, Lever and Ashby. You can also import a single job from a link or paste one in by hand.
2. **Checks where you can apply from.** Each job is labelled Worldwide, Africa eligible, EMEA, Restricted or Unclear. The label comes from the location fields, timezone limits and phrases in the description (for example "must be authorized to work in the US"). This means a job tagged "Worldwide" that later says US only is still caught.
3. **Tracks applications.** Every job sits in a tracker with a status (New, Saved, Tailored, Applied, Interviewing, Offer, Rejected, Archived), notes and the date you applied. The tracker exports to .xlsx or .csv.
4. **Scores your fit.** Each job gets a score from 0 to 100 based on skill coverage, years of experience, job title and eligibility. The score is an estimate of fit, not a hiring probability. The same breakdown shows which required and preferred skills you are missing.
5. **Tailors your resume.** You can keep several master resumes (for example one for Data Engineer roles and one for Data Analyst roles). A tailored version picks and rewords your own bullets for the job and fits on one page. It is exported as an ATS-friendly PDF (one column, standard headings, real text).
6. **Writes cover letters.** Cover letters use only facts from your resume.
7. **Keeps you in control.** Every draft opens in an editor with its warnings. The PDF can only be downloaded after you approve it. The app never sends anything on your behalf.

## How it avoids made-up claims

Tailoring is checked against the master resume after every draft:

1. Company names, job titles, dates, education and certifications always come from the master resume. The AI can only reorder and reword bullets.
2. A rewritten bullet that adds a new number (for example "45%" when the original said "30%") or a tool that was not used in that role is put back to its original wording.
3. Skills that are not in your resume or settings are removed. Skills you mark as Familiar are listed last and never described as strengths.
4. The summary cannot claim more years of experience than your settings allow.

Each of these leaves a warning on the draft, so you can see exactly what was changed and why.

## Job sources and their terms

Jobber only uses sources that publish their listings for reuse. It does not scrape LinkedIn, Indeed or Glassdoor, because their terms forbid it. A link from those sites is refused with a message asking you to add the job by hand instead.

| Source | What it is | Terms |
| --- | --- | --- |
| Himalayas | Remote job API | Link back to the original post |
| Jobicy | Remote job API | Credit Jobicy and link to the original post |
| Remotive | Remote job API | Link back, and only a few requests a day |
| Remote OK | Remote job API | Link back and mention Remote OK |
| Arbeitnow | Job board API (mostly Europe) | Only remote jobs are kept |
| Greenhouse, Lever, Ashby | Public company job boards | Published by the companies for their own careers pages |

Every listing shows its source and links to the original post. Searches run at most once a day per search, which keeps the app well inside these limits. When a source refuses a request or rate limits it, the run is logged as partial and the error is shown on the Searches page.

## AI is free and optional

The app works without any AI. With no key it picks and orders your own bullets for each job without rewording them, and the cover letter is a plain template.

To turn on rewording, add at least one free API key. The app tries them in order and moves to the next one if a provider fails or hits its daily limit.

| Provider | Where to get a free key | Setting |
| --- | --- | --- |
| Google Gemini | https://aistudio.google.com/apikey | `GEMINI_API_KEY` |
| Groq | https://console.groq.com/keys | `GROQ_API_KEY` |
| OpenRouter (free models) | https://openrouter.ai/keys | `OPENROUTER_API_KEY` |

Free tiers have daily limits and some providers may use free-tier data to improve their models. Model names also change often, so if a provider returns "model not found", copy the current model ID from its console into `GEMINI_MODEL`, `GROQ_MODEL` or `OPENROUTER_MODEL`.

## Tech stack

1. Next.js (App Router) with TypeScript and Tailwind CSS
2. Supabase for accounts, the Postgres database and private file storage
3. `@react-pdf/renderer` for the PDFs, `exceljs` for the spreadsheet export
4. `unpdf` and `mammoth` to read uploaded PDF and DOCX resumes
5. Vercel for hosting and the daily scheduled search

The database schema is in `supabase/migrations`. Job listings are stored once in a shared table. Everything personal (resumes, settings, the tracker and drafts) is private to its owner through row level security.

## Running it locally

You need Node.js 22.6 or newer.

1. Install the packages.

   ```bash
   npm install
   ```

2. Copy the settings file and fill it in.

   ```bash
   cp .env.example .env.local
   ```

   The Supabase URL and publishable key are already filled in for the jobber project. Add `SUPABASE_SERVICE_ROLE_KEY` from Supabase (Project Settings, API Keys). It is a secret, so never commit it. Add a free AI key if you want rewording, and any random string for `CRON_SECRET`.

3. Start the app and open http://localhost:3000.

   ```bash
   npm run dev
   ```

4. Create an account, then follow this order: upload a master resume on the Resumes page, set your skill levels on the Settings page, create a saved search on the Searches page and press Run now.

To run the tests:

```bash
npm test
```

## Deploying to Vercel

1. Import the GitHub repository into Vercel.
2. Add the same environment variables as in `.env.local`, with `NEXT_PUBLIC_SITE_URL` set to the Vercel URL.
3. In Supabase, go to Authentication, URL Configuration and add the Vercel URL to the redirect URLs, so the confirmation email links back to the app.
4. `vercel.json` already schedules the daily search. Vercel sends `CRON_SECRET` with each call.

## Limits

1. The skill matching uses a built-in list of about 180 common skills. A skill that is not on the list is still compared when it appears in your settings, but it will not be picked out of a job description.
2. The eligibility label is a best guess from the text. Always read the job post before applying, and treat Unclear jobs with care.
3. The one-page check is an estimate of line count. Very long bullets can still push the PDF onto a second page, so check the download.
4. Scanned (image only) PDFs cannot be read. Upload a DOCX or a text-based PDF instead.

## Planned next

1. Two-way sync with Google Sheets
2. Email alerts for new strong matches
3. Gmail tracking that updates statuses when a company replies
4. A browser extension that saves the job you are viewing, including on sites that cannot be scraped
5. Interview preparation from the gap report
