import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { STATUS_LABELS, SOURCE_LABELS, type Status } from "@/lib/constants";
import { ELIGIBILITY_LABELS, type Eligibility } from "@/lib/jobs/types";
import type { UserJobRow } from "@/lib/services/context";
import type { MatchBreakdown } from "@/lib/resume/score";

export const runtime = "nodejs";

const COLUMNS = [
  { header: "Fit score", key: "score", width: 10 },
  { header: "Fit", key: "fit", width: 10 },
  { header: "Status", key: "status", width: 14 },
  { header: "Title", key: "title", width: 40 },
  { header: "Company", key: "company", width: 24 },
  { header: "Can apply", key: "eligibility", width: 16 },
  { header: "Location", key: "location", width: 24 },
  { header: "Pay", key: "pay", width: 18 },
  { header: "Missing skills", key: "missing", width: 30 },
  { header: "Posted", key: "posted", width: 12 },
  { header: "Applied on", key: "applied", width: 12 },
  { header: "Source", key: "source", width: 14 },
  { header: "Link", key: "link", width: 50 },
  { header: "Notes", key: "notes", width: 40 },
] as const;

const day = (iso: string | null) => (iso ? iso.slice(0, 10) : "");

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? "" : String(v);
  // Stop spreadsheet apps from running cell text as a formula.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export async function GET(request: Request) {
  const format = new URL(request.url).searchParams.get("format") === "csv" ? "csv" : "xlsx";
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("user_jobs")
    .select("id, status, match_score, match_breakdown, notes, applied_at, created_at, job:jobs(*)")
    .order("match_score", { ascending: false, nullsFirst: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const rows = ((data ?? []) as unknown as UserJobRow[]).map((r) => {
    const m = r.match_breakdown as MatchBreakdown | null;
    return {
      score: r.match_score ?? "",
      fit: m?.label ?? "",
      status: STATUS_LABELS[r.status as Status] ?? r.status,
      title: r.job.title,
      company: r.job.company,
      eligibility: ELIGIBILITY_LABELS[r.job.eligibility as Eligibility] ?? r.job.eligibility,
      location: r.job.location ?? "",
      pay: r.job.salary_text ?? "",
      missing: m?.missingRequired?.join(", ") ?? "",
      posted: day(r.job.posted_at),
      applied: day(r.applied_at),
      source: SOURCE_LABELS[r.job.source] ?? r.job.source,
      link: r.job.apply_url ?? r.job.url,
      notes: r.notes ?? "",
    };
  });
  const stamp = new Date().toISOString().slice(0, 10);

  if (format === "csv") {
    const lines = [COLUMNS.map((c) => c.header).join(","), ...rows.map((r) => COLUMNS.map((c) => csvCell(r[c.key])).join(","))];
    return new NextResponse("﻿" + lines.join("\r\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="jobber-applications-${stamp}.csv"`,
      },
    });
  }

  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Jobber";
  const ws = wb.addWorksheet("Applications", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = COLUMNS.map((c) => ({ header: c.header, key: c.key, width: c.width }));
  ws.getRow(1).font = { bold: true };
  ws.autoFilter = { from: "A1", to: { row: 1, column: COLUMNS.length } };
  for (const r of rows) {
    const row = ws.addRow(r);
    const link = row.getCell("link");
    if (typeof r.link === "string" && r.link.startsWith("http")) link.value = { text: r.link, hyperlink: r.link };
  }
  // Drop-down list on the Status column so it can be updated inside the spreadsheet too.
  const statusList = `"${Object.values(STATUS_LABELS).join(",")}"`;
  for (let i = 2; i <= rows.length + 1; i++) {
    ws.getCell(`C${i}`).dataValidation = { type: "list", allowBlank: true, formulae: [statusList] };
  }
  const buffer = await wb.xlsx.writeBuffer();
  return new NextResponse(new Uint8Array(buffer as ArrayBuffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="jobber-applications-${stamp}.xlsx"`,
    },
  });
}
