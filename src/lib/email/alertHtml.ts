/** The alert email body, in the same black and white style as the app. Pure, so it can be tested. */

export interface AlertJob {
  title: string;
  company: string;
  score: number;
  eligibility: string;
  pay: string | null;
  url: string;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function alertSubject(jobs: AlertJob[]): string {
  const top = jobs[0];
  return jobs.length === 1
    ? `New match: ${top.title} at ${top.company} (${top.score})`
    : `${jobs.length} new strong matches, top: ${top.title} at ${top.company}`;
}

export function alertHtml(jobs: AlertJob[], siteUrl: string, minScore: number): string {
  const rows = jobs
    .map(
      (j) => `
      <tr>
        <td style="padding:14px 0;border-bottom:1px solid #000000;">
          <a href="${esc(j.url)}" style="font-size:16px;font-weight:600;color:#000000;text-decoration:none;">${esc(j.title)}</a>
          <div style="font-size:13px;color:#555555;margin-top:2px;">${esc(j.company)} · ${esc(j.eligibility)}${j.pay ? ` · ${esc(j.pay)}` : ""}</div>
        </td>
        <td style="padding:14px 0 14px 12px;border-bottom:1px solid #000000;text-align:right;vertical-align:top;font-family:Menlo,Consolas,monospace;font-size:15px;font-weight:700;">${j.score}</td>
      </tr>`,
    )
    .join("");
  return `<!doctype html><html><body style="margin:0;padding:0;background:#ffffff;font-family:Segoe UI,Helvetica,Arial,sans-serif;color:#000000;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px;"><tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;border:1px solid #000000;">
      <tr><td style="background:#000000;padding:20px 24px;">
        <span style="display:inline-block;background:#ffffff;padding:6px 10px;font-family:Menlo,Consolas,monospace;font-size:14px;font-weight:700;letter-spacing:4px;color:#000000;">[JOBBER]</span>
      </td></tr>
      <tr><td style="padding:24px;">
        <h1 style="margin:0 0 6px;font-size:20px;">New strong matches</h1>
        <p style="margin:0 0 12px;font-size:14px;color:#555555;">Jobs from your saved searches with a fit score of ${minScore} or more, open to applicants in your region.</p>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #000000;">${rows}</table>
        <table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:20px;"><tr>
          <td style="border:1px solid #000000;"><a href="${esc(siteUrl)}/jobs" style="display:inline-block;padding:11px 20px;font-family:Menlo,Consolas,monospace;font-size:13px;letter-spacing:1px;text-transform:uppercase;color:#000000;text-decoration:none;">Open my jobs &rarr;</a></td>
        </tr></table>
        <p style="margin:20px 0 0;font-size:12px;color:#777777;">The fit score is an estimate, not a hiring prediction. Change or turn off these alerts on the Connections page.</p>
      </td></tr>
    </table>
  </td></tr></table></body></html>`;
}
