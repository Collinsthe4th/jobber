import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { mergeSheet, normalizeDate, safeCell, type AppRow } from "../src/lib/sync/sheetMerge.ts";
import { classifyEmail, matchJob, nextStatus, parseGmailVerification, type CandidateJob } from "../src/lib/inbox/classify.ts";
import { verifySvixSignature } from "../src/lib/email/webhook.ts";
import { alertHtml, alertSubject } from "../src/lib/email/alertHtml.ts";

const row = (over: Partial<AppRow>): AppRow => ({
  id: "a",
  fit: 80,
  status: "applied",
  title: "Data Engineer",
  company: "Paystack",
  eligibility: "Worldwide",
  location: "Remote",
  pay: "",
  missing: "dbt",
  posted: "2026-11-20",
  appliedOn: "2026-11-25",
  source: "Himalayas",
  link: "https://example.com",
  notes: "",
  snapshot: { status: "Applied", applied: "2026-11-25", notes: "" },
  ...over,
});

test("sheet edits flow into the app", () => {
  const sheet = [
    ["Jobber ID", "Fit", "Status", "Title", "Company", "Can apply", "Location", "Pay", "Missing skills", "Posted", "Applied on", "Source", "Link", "Notes"],
    ["a", "80", "Interviewing", "Data Engineer", "Paystack", "Worldwide", "Remote", "", "dbt", "2026-11-20", "2026-11-25", "Himalayas", "https://example.com", "Call on Friday"],
  ];
  const r = mergeSheet([row({})], sheet);
  assert.deepEqual(r.appUpdates, [{ id: "a", status: "interviewing", notes: "Call on Friday" }]);
  assert.equal(r.grid[1][2], "Interviewing");
  assert.deepEqual(r.snapshots.get("a"), { status: "Interviewing", applied: "2026-11-25", notes: "Call on Friday" });
});

test("app changes win when the sheet was not edited", () => {
  const sheet = [
    ["Jobber ID", "Fit", "Status"],
    ["a", "80", "Applied", "", "", "", "", "", "", "", "2026-11-25", "", "", ""],
  ];
  const r = mergeSheet([row({ status: "rejected" })], sheet);
  assert.deepEqual(r.appUpdates, []);
  assert.equal(r.grid[1][2], "Rejected");
});

test("first sync writes the app version and ignores the empty sheet", () => {
  const r = mergeSheet([row({ snapshot: null }), row({ id: "b", fit: 90, snapshot: null })], []);
  assert.equal(r.appUpdates.length, 0);
  assert.equal(r.grid.length, 3);
  assert.equal(r.grid[1][0], "b", "sorted by fit, best first");
});

test("bad status labels are ignored and reported", () => {
  const sheet = [
    ["Jobber ID", "Fit", "Status"],
    ["a", "80", "Waiting", "", "", "", "", "", "", "", "2026-11-25", "", "", ""],
  ];
  const r = mergeSheet([row({})], sheet);
  assert.deepEqual(r.appUpdates, []);
  assert.equal(r.ignored.length, 1);
  assert.equal(r.grid[1][2], "Applied");
});

test("dates and formula injection", () => {
  assert.equal(normalizeDate("30/11/2026"), "2026-11-30");
  assert.equal(normalizeDate("2026-1-5"), "2026-01-05");
  assert.equal(normalizeDate("46356"), "2026-11-30");
  assert.equal(normalizeDate("next week"), null);
  assert.equal(normalizeDate(""), "");
  assert.equal(safeCell("=IMPORTXML(1)"), "'=IMPORTXML(1)");
});

test("email classification", () => {
  assert.equal(classifyEmail("Thank you for applying to Paystack", "We have received your application.").category, "acknowledged");
  assert.equal(
    classifyEmail("Application received", "Thank you for applying. If you are shortlisted, we will invite you to an interview.").category,
    "acknowledged",
  );
  assert.equal(classifyEmail("Next steps", "We would love to schedule a call. Please book a time on calendly.com/acme").category, "interview");
  assert.equal(
    classifyEmail("Your application", "Thank you for your interview. Unfortunately we have decided to move forward with other candidates.").category,
    "rejected",
  );
  assert.equal(classifyEmail("Offer", "We are pleased to offer you the role. Your offer letter is attached.").category, "offer");
  const other = classifyEmail("Newsletter", "Here is our product update");
  assert.equal(other.category, "other");
  assert.ok(other.unsure);
});

test("status moves only forward, except rejections and offers", () => {
  assert.equal(nextStatus("saved", "acknowledged"), "applied");
  assert.equal(nextStatus("interviewing", "acknowledged"), null);
  assert.equal(nextStatus("applied", "interview"), "interviewing");
  assert.equal(nextStatus("interviewing", "rejected"), "rejected");
  assert.equal(nextStatus("offer", "rejected"), null);
  assert.equal(nextStatus("applied", "offer"), "offer");
});

test("emails are matched to the right tracked job", () => {
  const jobs: CandidateJob[] = [
    { userJobId: "1", company: "Paystack Inc.", title: "Data Engineer", status: "applied", updatedAt: "2026-11-20" },
    { userJobId: "2", company: "Flutterwave", title: "Data Analyst", status: "applied", updatedAt: "2026-11-21" },
  ];
  const m = matchJob({ fromAddress: "no-reply@greenhouse.io", fromName: "Paystack Recruiting", subject: "Your application", text: "" }, jobs);
  assert.equal(m?.job.userJobId, "1");
  const byDomain = matchJob({ fromAddress: "talent@flutterwave.com", fromName: "Talent", subject: "Hello", text: "" }, jobs);
  assert.equal(byDomain?.job.userJobId, "2");
  assert.equal(matchJob({ fromAddress: "x@news.com", fromName: "News", subject: "Weekly", text: "" }, jobs), null);
});

test("Gmail forwarding confirmation is recognised", () => {
  const v = parseGmailVerification(
    "forwarding-noreply@google.com",
    "(#123456789) Gmail Forwarding Confirmation - Receive Mail from you@gmail.com",
    "Confirmation code: 123456789\nTo allow, click https://mail-settings.google.com/mail/vf-abc123-xyz\n",
  );
  assert.deepEqual(v, { code: "123456789", link: "https://mail-settings.google.com/mail/vf-abc123-xyz" });
  assert.equal(parseGmailVerification("hr@acme.com", "Interview", "hello"), null);
});

test("Svix webhook signatures", () => {
  const secret = "whsec_" + Buffer.from("supersecretkey123").toString("base64");
  const body = '{"type":"email.received"}';
  const now = 1_800_000_000;
  const sig = createHmac("sha256", Buffer.from("supersecretkey123")).update(`msg_1.${now}.${body}`).digest("base64");
  assert.ok(verifySvixSignature(body, { id: "msg_1", timestamp: String(now), signature: `v1,${sig}` }, secret, now));
  assert.ok(!verifySvixSignature(body + " ", { id: "msg_1", timestamp: String(now), signature: `v1,${sig}` }, secret, now));
  assert.ok(!verifySvixSignature(body, { id: "msg_1", timestamp: String(now), signature: `v1,${sig}` }, secret, now + 600));
});

test("alert email escapes job text", () => {
  const jobs = [{ title: "<b>Data</b> Engineer", company: "Acme & Co", score: 88, eligibility: "Worldwide", pay: null, url: "https://x/jobs/1" }];
  const html = alertHtml(jobs, "https://x", 70);
  assert.ok(html.includes("&lt;b&gt;Data&lt;/b&gt; Engineer"));
  assert.ok(html.includes("Acme &amp; Co"));
  assert.equal(alertSubject(jobs), "New match: <b>Data</b> Engineer at Acme & Co (88)");
});
