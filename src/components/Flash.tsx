export function Flash({ error, message }: { error?: string; message?: string }) {
  if (!error && !message) return null;
  return (
    <div
      role={error ? "alert" : "status"}
      className={`mb-4 flex gap-3 rounded-[var(--radius-control)] border px-4 py-3 text-sm ${error ? "border-line-strong bg-raised text-ink" : "border-line bg-raised text-soft"}`}
    >
      <span aria-hidden className={`mt-1.5 size-1.5 shrink-0 rounded-full ${error ? "bg-ink" : "bg-mute"}`} />
      <span>{error ?? message}</span>
    </div>
  );
}
