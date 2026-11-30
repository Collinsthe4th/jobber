/**
 * Two-way merge between the tracker and the Google Sheet. Pure functions, no network.
 *
 * Only three columns can be edited in the sheet: Status, Applied on and Notes. Everything else
 * is rewritten from the app on every sync. To tell a sheet edit apart from an app edit, each row
 * keeps a snapshot of what the sheet held after the last sync. A sheet value that differs from
 * the snapshot was changed in the sheet, so it wins and is copied into the app.
 */

export const STATUS_KEYS = ["new", "saved", "tailored", "applied", "interviewing", "offer", "rejected", "archived"] as const;
export type StatusKey = (typeof STATUS_KEYS)[number];

export const STATUS_TO_LABEL: Record<StatusKey, string> = {
  new: "New",
  saved: "Saved",
  tailored: "Tailored",
  applied: "Applied",
  interviewing: "Interviewing",
  offer: "Offer",
  rejected: "Rejected",
  archived: "Archived",
};

export const HEADER = [
  "Jobber ID",
  "Fit",
  "Status",
  "Title",
  "Company",
  "Can apply",
  "Location",
  "Pay",
  "Missing skills",
  "Posted",
  "Applied on",
  "Source",
  "Link",
  "Notes",
] as const;

const COL = Object.fromEntries(HEADER.map((h, i) => [h, i])) as Record<(typeof HEADER)[number], number>;

export interface Snapshot {
  status: string;
  applied: string;
  notes: string;
}

export interface AppRow {
  id: string;
  fit: number | null;
  status: StatusKey;
  title: string;
  company: string;
  eligibility: string;
  location: string;
  pay: string;
  missing: string;
  posted: string;
  appliedOn: string; // YYYY-MM-DD or ""
  source: string;
  link: string;
  notes: string;
  snapshot: Snapshot | null;
}

export interface AppUpdate {
  id: string;
  status?: StatusKey;
  appliedOn?: string | null;
  notes?: string;
}

export function labelToStatus(label: string): StatusKey | null {
  const v = label.trim().toLowerCase();
  return (STATUS_KEYS as readonly string[]).includes(v) ? (v as StatusKey) : null;
}

/** Accepts 2026-11-30, 30/11/2026 or a Sheets serial date, and returns YYYY-MM-DD or null. */
export function normalizeDate(value: string): string | null {
  const v = value.trim();
  if (!v) return "";
  let m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  // Day first, as written in Nigeria and the UK.
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  if (/^\d{5}$/.test(v)) {
    const d = new Date(Date.UTC(1899, 11, 30) + Number(v) * 86_400_000);
    return d.toISOString().slice(0, 10);
  }
  return null;
}

/** Stops the sheet from treating text such as "=IMPORTXML(...)" as a formula. */
export function safeCell(value: string | number | null | undefined): string | number {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return value;
  return /^[=+\-@]/.test(value) ? `'${value}` : value;
}

export interface MergeResult {
  appUpdates: AppUpdate[];
  /** The full grid to write, header first. */
  grid: (string | number)[][];
  /** Snapshot to store for each row after the write. */
  snapshots: Map<string, Snapshot>;
  ignored: { row: number; reason: string }[];
}

export function mergeSheet(appRows: AppRow[], sheetValues: string[][]): MergeResult {
  const byId = new Map(appRows.map((r) => [r.id, { ...r }]));
  const appUpdates: AppUpdate[] = [];
  const ignored: MergeResult["ignored"] = [];

  // Find the header so a moved header row or extra blank rows do not break the read.
  const headerIndex = sheetValues.findIndex((row) => (row[0] ?? "").trim() === HEADER[0]);
  const dataRows = headerIndex >= 0 ? sheetValues.slice(headerIndex + 1) : [];

  dataRows.forEach((row, i) => {
    const id = (row[COL["Jobber ID"]] ?? "").trim();
    if (!id) return;
    const app = byId.get(id);
    if (!app || !app.snapshot) return; // New to the sheet or never synced: the app version is written.
    const snap = app.snapshot;
    const update: AppUpdate = { id };

    const sheetStatus = (row[COL.Status] ?? "").trim();
    if (sheetStatus !== snap.status) {
      const key = labelToStatus(sheetStatus);
      if (key) {
        update.status = key;
        app.status = key;
      } else {
        ignored.push({ row: headerIndex + 2 + i, reason: `Unknown status "${sheetStatus}"` });
      }
    }

    const sheetApplied = (row[COL["Applied on"]] ?? "").trim();
    if (sheetApplied !== snap.applied) {
      const d = normalizeDate(sheetApplied);
      if (d !== null) {
        update.appliedOn = d || null;
        app.appliedOn = d;
      } else {
        ignored.push({ row: headerIndex + 2 + i, reason: `Could not read the date "${sheetApplied}"` });
      }
    }

    const sheetNotes = row[COL.Notes] ?? "";
    if (sheetNotes !== snap.notes) {
      update.notes = sheetNotes.slice(0, 5000);
      app.notes = update.notes;
    }

    if (Object.keys(update).length > 1) appUpdates.push(update);
  });

  const ordered = [...byId.values()].sort((a, b) => (b.fit ?? -1) - (a.fit ?? -1) || a.title.localeCompare(b.title));
  const snapshots = new Map<string, Snapshot>();
  const grid: (string | number)[][] = [[...HEADER]];
  for (const r of ordered) {
    const statusLabel = STATUS_TO_LABEL[r.status];
    grid.push([
      r.id,
      r.fit ?? "",
      statusLabel,
      safeCell(r.title),
      safeCell(r.company),
      r.eligibility,
      safeCell(r.location),
      safeCell(r.pay),
      safeCell(r.missing),
      r.posted,
      r.appliedOn,
      r.source,
      safeCell(r.link),
      safeCell(r.notes),
    ]);
    snapshots.set(r.id, { status: statusLabel, applied: r.appliedOn, notes: r.notes });
  }
  return { appUpdates, grid, snapshots, ignored };
}
