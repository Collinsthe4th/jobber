"use client";

import { useState } from "react";

/**
 * A text box for a list of values. It keeps the raw text while the user types, so a
 * trailing comma or an empty new line is not removed mid-word.
 */
export function ListInput({
  value,
  onChange,
  separator = ",",
  rows = 2,
  label,
  single = false,
  placeholder,
}: {
  value: string[];
  onChange: (v: string[]) => void;
  separator?: "," | "\n";
  rows?: number;
  label?: string;
  single?: boolean;
  placeholder?: string;
}) {
  const [raw, setRaw] = useState(value.join(separator === "," ? ", " : "\n"));
  const handle = (text: string) => {
    setRaw(text);
    onChange(
      text
        .split(separator)
        .map((s) => s.trim())
        .filter(Boolean),
    );
  };
  return single ? (
    <input aria-label={label} className="input" value={raw} placeholder={placeholder} onChange={(e) => handle(e.target.value)} />
  ) : (
    <textarea aria-label={label} className="input" rows={rows} value={raw} placeholder={placeholder} onChange={(e) => handle(e.target.value)} />
  );
}
