import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { accessToken, GoogleAuthError, type Connection } from "./oauth";
import { HEADER, mergeSheet, STATUS_TO_LABEL, type AppRow, type StatusKey } from "@/lib/sync/sheetMerge";
import { ELIGIBILITY_LABELS, type Eligibility } from "@/lib/jobs/types";
import { SOURCE_LABELS } from "@/lib/constants";

const API = "https://sheets.googleapis.com/v4/spreadsheets";
const TAB = "Applications";
const LAST_COL = String.fromCharCode(64 + HEADER.length); // N

class SheetsError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function call<T>(token: string, url: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    const msg = body.match(/"message":\s*"([^"]+)"/)?.[1] ?? `HTTP ${res.status}`;
    throw new SheetsError(`Google Sheets: ${msg}`, res.status);
  }
  return res.json() as Promise<T>;
}

/** Creates the "Jobber Applications" sheet with a frozen header, a status drop-down and a hidden ID column. */
export async function createSpreadsheet(token: string) {
  const created = await call<{ spreadsheetId: string; spreadsheetUrl: string; sheets: { properties: { sheetId: number } }[] }>(token, API, {
    method: "POST",
    body: JSON.stringify({
      properties: { title: "Jobber Applications" },
      sheets: [{ properties: { title: TAB, gridProperties: { frozenRowCount: 1 } } }],
    }),
  });
  const sheetId = created.sheets[0].properties.sheetId;
  await call(token, `${API}/${created.spreadsheetId}:batchUpdate`, {
    method: "POST",
    body: JSON.stringify({
      requests: [
        // Status drop-down, so a typo cannot break the sync.
        {
          setDataValidation: {
            range: { sheetId, startRowIndex: 1, startColumnIndex: 2, endColumnIndex: 3 },
            rule: {
              condition: { type: "ONE_OF_LIST", values: Object.values(STATUS_TO_LABEL).map((v) => ({ userEnteredValue: v })) },
              strict: true,
              showCustomUi: true,
            },
          },
        },
        // The ID column links rows to Jobber. Hidden so it is not edited by accident.
        { updateDimensionProperties: { range: { sheetId, dimension: "COLUMNS", startIndex: 0, endIndex: 1 }, properties: { hiddenByUser: true }, fields: "hiddenByUser" } },
        // Black header row with white bold text, to match the app.
        {
          repeatCell: {
            range: { sheetId, startRowIndex: 0, endRowIndex: 1 },
            cell: {
              userEnteredFormat: {
                backgroundColor: { red: 0, green: 0, blue: 0 },
                textFormat: { bold: true, foregroundColor: { red: 1, green: 1, blue: 1 } },
              },
            },
            fields: "userEnteredFormat(backgroundColor,textFormat)",
          },
        },
      ],
    }),
  });
  return { spreadsheetId: created.spreadsheetId, spreadsheetUrl: created.spreadsheetUrl, sheetId };
}

interface TrackerRow {
  id: string;
  job_id: string;
  status: StatusKey;
  match_score: number | null;
  match_breakdown: { missingRequired?: string[] } | null;
  notes: string | null;
  applied_at: string | null;
  sheet_snapshot: AppRow["snapshot"];
  job: {
    title: string;
    company: string;
    eligibility: Eligibility;
    location: string | null;
    salary_text: string | null;
    posted_at: string | null;
    source: string;
    url: string;
    apply_url: string | null;
  };
}

const day = (iso: string | null) => (iso ? iso.slice(0, 10) : "");

export interface SyncResult {
  rows: number;
  fromSheet: number;
  ignored: { row: number; reason: string }[];
  spreadsheetUrl: string;
}

/**
 * Two-way sync for one user. Reads the sheet, copies sheet edits (status, applied date, notes)
 * into the tracker, then rewrites the sheet from the tracker. Runs with the service role, so
 * every query is filtered by user id.
 */
export async function syncSheet(admin: SupabaseClient, userId: string): Promise<SyncResult> {
  const { data: conn } = await admin.from("google_connections").select("*").eq("user_id", userId).maybeSingle<Connection>();
  if (!conn) throw new Error("Google is not connected");

  try {
    const token = await accessToken(admin, conn);
    let { spreadsheet_id: spreadsheetId, spreadsheet_url: spreadsheetUrl } = conn;
    if (!spreadsheetId) {
      const created = await createSpreadsheet(token);
      spreadsheetId = created.spreadsheetId;
      spreadsheetUrl = created.spreadsheetUrl;
      await admin
        .from("google_connections")
        .update({ spreadsheet_id: spreadsheetId, spreadsheet_url: spreadsheetUrl, sheet_id: created.sheetId })
        .eq("user_id", userId);
    }

    const { data: tracker, error } = await admin
      .from("user_jobs")
      .select("id, job_id, status, match_score, match_breakdown, notes, applied_at, sheet_snapshot, job:jobs(title, company, eligibility, location, salary_text, posted_at, source, url, apply_url)")
      .eq("user_id", userId)
      .neq("status", "archived")
      .limit(2000);
    if (error) throw new Error(error.message);

    const appRows: AppRow[] = ((tracker ?? []) as unknown as TrackerRow[]).map((r) => ({
      id: r.id,
      fit: r.match_score,
      status: r.status,
      title: r.job.title,
      company: r.job.company,
      eligibility: ELIGIBILITY_LABELS[r.job.eligibility] ?? r.job.eligibility,
      location: r.job.location ?? "",
      pay: r.job.salary_text ?? "",
      missing: r.match_breakdown?.missingRequired?.join(", ") ?? "",
      posted: day(r.job.posted_at),
      appliedOn: day(r.applied_at),
      source: SOURCE_LABELS[r.job.source] ?? r.job.source,
      link: r.job.apply_url ?? (r.job.url.startsWith("http") ? r.job.url : ""),
      notes: r.notes ?? "",
      snapshot: r.sheet_snapshot ?? null,
    }));

    const read = await call<{ values?: string[][] }>(token, `${API}/${spreadsheetId}/values/${encodeURIComponent(`${TAB}!A1:${LAST_COL}`)}?valueRenderOption=FORMATTED_VALUE`);
    const merged = mergeSheet(appRows, read.values ?? []);

    for (const u of merged.appUpdates) {
      const patch: Record<string, unknown> = {};
      if (u.status) patch.status = u.status;
      if (u.appliedOn !== undefined) patch.applied_at = u.appliedOn ? `${u.appliedOn}T12:00:00Z` : null;
      if (u.notes !== undefined) patch.notes = u.notes;
      await admin.from("user_jobs").update(patch).eq("id", u.id).eq("user_id", userId);
    }

    await call(token, `${API}/${spreadsheetId}/values/${encodeURIComponent(`${TAB}!A1`)}?valueInputOption=USER_ENTERED`, {
      method: "PUT",
      body: JSON.stringify({ majorDimension: "ROWS", values: merged.grid }),
    });
    // Clear any old rows below the new data (jobs that were archived since the last sync).
    await call(token, `${API}/${spreadsheetId}/values/${encodeURIComponent(`${TAB}!A${merged.grid.length + 1}:${LAST_COL}`)}:clear`, { method: "POST", body: "{}" });

    // Save every row's snapshot in a few batched upserts instead of one query per row.
    const jobIds = new Map(((tracker ?? []) as unknown as TrackerRow[]).map((r) => [r.id, r.job_id]));
    const snapRows = [...merged.snapshots].map(([id, sheet_snapshot]) => ({ id, user_id: userId, job_id: jobIds.get(id)!, sheet_snapshot }));
    for (let i = 0; i < snapRows.length; i += 500) {
      const { error: snapError } = await admin.from("user_jobs").upsert(snapRows.slice(i, i + 500), { onConflict: "id" });
      if (snapError) throw new Error(`Saving sync state failed: ${snapError.message}`);
    }
    await admin.from("google_connections").update({ last_synced_at: new Date().toISOString(), last_sync_error: null }).eq("user_id", userId);
    return { rows: merged.grid.length - 1, fromSheet: merged.appUpdates.length, ignored: merged.ignored, spreadsheetUrl: spreadsheetUrl ?? "" };
  } catch (err) {
    let message = (err as Error).message;
    if (err instanceof GoogleAuthError && err.code === "invalid_grant") {
      message = "Google access was removed or expired. Connect Google again.";
    } else if (err instanceof SheetsError && err.status === 404) {
      // The sheet was deleted in Drive. Forget it so the next sync creates a new one.
      await admin.from("google_connections").update({ spreadsheet_id: null, spreadsheet_url: null, sheet_id: null }).eq("user_id", userId);
      await admin.from("user_jobs").update({ sheet_snapshot: null }).eq("user_id", userId);
      message = "The sheet was deleted, so a new one will be created on the next sync.";
    }
    await admin.from("google_connections").update({ last_sync_error: message }).eq("user_id", userId);
    throw new Error(message);
  }
}
