import { test } from "node:test";
import assert from "node:assert/strict";
import { parseHnComment, parseRedditPost, parseRssItems, deobfuscateEmails } from "../src/lib/jobs/communitySources.ts";
import { extractApplyEmail, pickApplyLink } from "../src/lib/jobs/text.ts";

test("apply emails are found and junk addresses skipped", () => {
  assert.equal(extractApplyEmail("Send your CV to jobs@acme.ng and we will reply"), "jobs@acme.ng");
  assert.equal(extractApplyEmail("Read our policy at privacy@acme.com"), null);
  assert.equal(extractApplyEmail("", "mailto:hire@acme.com?subject=Hi"), "hire@acme.com");
  assert.equal(deobfuscateEmails("email jobs [at] acme [dot] com"), "email jobs@acme.com");
});

test("apply links prefer hiring systems and careers pages", () => {
  assert.equal(pickApplyLink(["https://acme.com", "https://jobs.lever.co/acme/123"]), "https://jobs.lever.co/acme/123");
  assert.equal(pickApplyLink(["https://acme.com/blog"]), null);
});

test("HN Who is hiring comments are parsed", () => {
  const job = parseHnComment({
    id: 42,
    author: "founder",
    created_at: "2026-11-02T15:00:00Z",
    text: 'Acme (YC W22) | Senior Data Engineer | REMOTE (Worldwide) | $120k<p>We build pipelines.<p>Apply: <a href="https:&#x2F;&#x2F;jobs.ashbyhq.com&#x2F;acme">https:&#x2F;&#x2F;jobs.ashbyhq.com&#x2F;acme</a>',
  });
  assert.ok(job);
  assert.equal(job.company, "Acme");
  assert.equal(job.title, "Senior Data Engineer");
  assert.equal(job.applyUrl, "https://jobs.ashbyhq.com/acme");
  assert.equal(job.eligibility, "global");
  assert.equal(job.salaryText, "$120k");
});

test("HN replies and posts without a way to apply are skipped", () => {
  assert.equal(parseHnComment({ id: 1, author: "x", text: "Is this role still open?" }), null);
  assert.equal(parseHnComment({ id: 2, author: "x", text: "Acme | Engineer | Onsite NYC<p>Ask me questions here." }), null);
});

test("Reddit hiring posts need an apply link or email", () => {
  const base = { id: "a1", permalink: "/r/forhire/comments/a1/x", author: "acmehr", subreddit: "forhire", created_utc: 1_800_000_000, is_self: true };
  const ok = parseRedditPost({ ...base, title: "[Hiring] React Developer at Acme (Remote, Worldwide) $40/hr", selftext: "Email your portfolio to hiring@acme.io" });
  assert.ok(ok);
  assert.equal(ok.company, "Acme");
  assert.equal(ok.applyEmail, "hiring@acme.io");
  assert.equal(ok.eligibility, "global");
  assert.equal(parseRedditPost({ ...base, title: "[For Hire] Designer available", selftext: "me@x.com" }), null);
  assert.equal(parseRedditPost({ ...base, title: "[Hiring] Writer", selftext: "DM me if interested" }), null);
});

test("RSS items are split with CDATA and regions", () => {
  const xml = `<rss><channel>
    <item><title><![CDATA[Acme: Data Analyst]]></title><region>Anywhere in the World</region>
    <link>https://weworkremotely.com/remote-jobs/acme-data-analyst</link><pubDate>Mon, 30 Nov 2026 09:01:01 +0000</pubDate>
    <description><![CDATA[<p>Analyse things</p>]]></description></item></channel></rss>`;
  const items = parseRssItems(xml);
  assert.equal(items.length, 1);
  assert.equal(items[0].title, "Acme: Data Analyst");
  assert.equal(items[0].region, "Anywhere in the World");
  assert.equal(items[0].description, "<p>Analyse things</p>");
});
