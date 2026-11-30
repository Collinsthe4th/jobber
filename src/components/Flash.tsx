export function Flash({ error, message }: { error?: string; message?: string }) {
  if (!error && !message) return null;
  return (
    <div
      role={error ? "alert" : "status"}
      className={`mb-4 flex gap-3 border px-4 py-3 text-sm ${error ? "border-ink bg-ink text-paper" : "border-dashed border-ink"}`}
    >
      <span className="shrink-0 font-mono text-xs uppercase tracking-wider">{error ? "Error" : "Note"}</span>
      <span>{error ?? message}</span>
    </div>
  );
}
