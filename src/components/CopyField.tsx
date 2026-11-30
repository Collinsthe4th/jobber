"use client";

import { useState } from "react";

/** A read-only value with a Copy button, for the forwarding address and the Gmail search. */
export function CopyField({ value, label, multiline = false }: { value: string; label: string; multiline?: boolean }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard access can be blocked. The text can still be selected by hand.
    }
  };
  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      {multiline ? (
        <textarea readOnly aria-label={label} value={value} rows={4} className="input font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
      ) : (
        <input readOnly aria-label={label} value={value} className="input font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
      )}
      <button type="button" onClick={copy} className="btn-ghost shrink-0 self-start">
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}
