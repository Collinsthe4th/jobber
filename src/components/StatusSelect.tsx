"use client";

import { useTransition } from "react";
import { STATUSES, STATUS_LABELS } from "@/lib/constants";
import { updateStatus } from "@/app/jobs/actions";

export function StatusSelect({ id, value }: { id: string; value: string }) {
  const [pending, start] = useTransition();
  return (
    <select
      aria-label="Application status"
      className="rounded-[var(--radius-control)] border border-line bg-raised px-2 py-1 text-xs text-ink disabled:opacity-50"
      defaultValue={value}
      disabled={pending}
      onChange={(e) => {
        const next = e.target.value;
        start(() => updateStatus(id, next));
      }}
    >
      {STATUSES.map((s) => (
        <option key={s} value={s}>
          {STATUS_LABELS[s]}
        </option>
      ))}
    </select>
  );
}
