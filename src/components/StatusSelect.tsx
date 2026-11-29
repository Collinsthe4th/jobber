"use client";

import { useTransition } from "react";
import { STATUSES, STATUS_LABELS } from "@/lib/constants";
import { updateStatus } from "@/app/jobs/actions";

export function StatusSelect({ id, value }: { id: string; value: string }) {
  const [pending, start] = useTransition();
  return (
    <select
      aria-label="Application status"
      className="rounded border border-stone-300 bg-white px-2 py-1 text-xs disabled:opacity-50"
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
