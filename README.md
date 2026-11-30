# Jobber

Live app: https://jobber-two-hazel.vercel.app

Jobber is a web app that finds remote jobs you can actually apply to, logs them in an application tracker and drafts a tailored one-page resume and cover letter for each job. It is built for people applying from outside the US and Europe, so every job is labelled by where applicants can be based.

## What it does

1. **Shows a home feed.** Every posting Jobber collects appears on the Feed page, newest first, whatever your saved searches say. You can filter by "Open to Nigeria", "In Nigeria", "Worldwide" or "Africa & EMEA", search, and save any job to your tracker with one tap.
2. **Finds jobs for Nigeria.** Postings come from public job APIs (Himalayas, Jobicy, Remotive, Remote OK, Arbeitnow), niche sources that link straight to the application (Hacker News "Who is hiring?", We Work Remotely, Working Nomads and Reddit hiring communities) and the job boards of companies that hire in Nigeria (for example Moniepoint, Paystack and ALX). Jobs based in Nigeria, including office roles in Lagos and Abuja, are kept alongside remote jobs open to Nigerian applicants.
3. **Checks where you can apply from.** Each job is labelled Nigeria, Worldwide, Africa, EMEA, Restricted or Unclear. The label comes from the location fields, timezone limits and phrases in the description (for example "must be authorized to work in the US"). Roles limited to another African country (for example "Kenya only") are marked Restricted.
4. **Tracks applications.** Every job sits in a tracker with a status (New, Saved, Tailored, Applied, Interviewing, Offer, Rejected, Archived), notes and the date you applied. The tracker exports to .xlsx or .csv and can sync with Google Sheets.
5. **Scores your fit.** Each job gets a score from 0 to 100 based on skill coverage, years of experience, job title and eligibility. The score is an estimate of fit, not a hiring probability.
6. **Tailors your resume and writes cover letters.** A tailored version picks and rewords your own bullets for the job, fits on one page and exports as an ATS-friendly PDF.
7. **Lets you apply from Jobber.** Each job has an apply page with your approved documents and ready answers for the form. Jobs that take applications by email are sent from your own Gmail with your resume attached. Jobs that use an employer form (Greenhouse, Lever, Workday and so on) still have to be submitted on the employer's site, because those forms only accept submissions made there.
8. **Keeps you in control.** Every draft opens in an editor with its warnings, a PDF can only be downloaded after you approve it, and nothing is sent until you press Send.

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
| Hacker News | Official Algolia API for the monthly "Who is hiring?" thread | Only posts with an application link or email are kept |
| We Work Remotely | Public RSS feed | Link back to the original post |
| Working Nomads | Public JSON feed | Link back to the original post |
| Reddit | Official Data API (free for personal, non-commercial use) | Needs your own Reddit app. Only [Hiring] posts with an application link or email are kept |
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
5. Vercel for hosting and the daily scheduled job
6. Google Sheets API and Resend for the connections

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

## Connections

The Connections page links Jobber to three outside services. Each one is optional, and the app works without them.

1. **Google Sheets.** Jobber creates a sheet called "Jobber Applications" in your Drive and keeps it in step with the tracker. Status, Applied on and Notes can be edited in the sheet, and those edits come back to Jobber. Every other column is rewritten from Jobber. Jobber only asks for access to the files it creates (the `drive.file` permission), so it cannot read the rest of your Drive and Google does not need to review the app.
2. **Email alerts.** After the daily searches, Jobber emails a digest of new jobs at or above your chosen fit score. Each job is only sent once. Alerts are sent through Resend.
3. **Email tracking.** You forward replies from companies to a private Jobber address (through a Gmail filter). Jobber sorts each email (received, interview, rejected, offer or other), matches it to a tracked job and moves the status forward. Every change can be undone, and only a 400-character snippet of each email is stored. I chose forwarding over reading Gmail directly, because Gmail access is a restricted Google permission that expires every 7 days until Google approves the app.

The daily job (Vercel Cron) runs the searches, sends the alerts and syncs the sheets. Status changes in the app also sync the sheet straight away.

### Setting up Google Sheets

1. In the [Google Cloud Console](https://console.cloud.google.com/), create a project and enable the **Google Sheets API** and **Google Drive API**.
2. Under **Google Auth Platform**, set up the consent screen (External), and add the scopes `openid`, `email` and `https://www.googleapis.com/auth/drive.file`.
3. Set the publishing status to **In production**. These scopes are not sensitive, so no review is needed, and tokens in "Testing" mode expire after 7 days.
4. Create an **OAuth client ID** of type Web application with the redirect URI `https://jobber-two-hazel.vercel.app/api/google/callback`.
5. Add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` to the Vercel environment variables and redeploy.

### Setting up Resend (alerts and email tracking)

1. Create a free account at [resend.com](https://resend.com) and an API key. Add it as `RESEND_API_KEY`.
2. In Resend, open Emails, then Receiving, and copy your receiving domain (it looks like `abcd1234.resend.app`). Add it as `RESEND_INBOUND_DOMAIN`.
3. Under Webhooks, add `https://jobber-two-hazel.vercel.app/api/inbound/resend` with the event `email.received`, then copy its signing secret into `RESEND_WEBHOOK_SECRET`.
4. Redeploy. Without your own domain, Resend's shared sender only delivers to the email address of the Resend account, so set the alert email to that address.

### Setting up Reddit (optional)

1. Sign in to Reddit, open [reddit.com/prefs/apps](https://www.reddit.com/prefs/apps) and create an app of type **script**. Use the live app URL as the redirect URI.
2. Add `REDDIT_CLIENT_ID` (the short code under the app name), `REDDIT_CLIENT_SECRET` and `REDDIT_USERNAME` to Vercel and redeploy.
3. Reddit's free API is for personal, non-commercial use. A public, paid version of Jobber would need Reddit's approval.

### Sending email applications from Gmail

On the Connect page, add your Gmail address and a Gmail app password (create one at [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords) after turning on 2-Step Verification). Jobber checks it with Gmail before saving it and stores it encrypted. Applications then go from your own address, and replies arrive in your inbox.

## Planned next

1. A browser extension that fills in employer forms and saves the job you are viewing
2. Interview preparation from the gap report
3. Your own domain for alerts and the forwarding address
