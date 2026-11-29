import "server-only";

type Mammoth = (input: { buffer: Buffer }) => Promise<{ value: string }>;

export const ACCEPTED_TYPES: Record<string, "pdf" | "docx" | "text"> = {
  "application/pdf": "pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "text/plain": "text",
  "text/markdown": "text",
};

export function fileKind(file: { name: string; type: string }): "pdf" | "docx" | "text" | null {
  if (ACCEPTED_TYPES[file.type]) return ACCEPTED_TYPES[file.type];
  const ext = file.name.toLowerCase().split(".").pop();
  if (ext === "pdf") return "pdf";
  if (ext === "docx") return "docx";
  if (ext === "txt" || ext === "md" || ext === "markdown") return "text";
  return null;
}

/** Reads the text out of an uploaded resume file. */
export async function extractResumeText(buffer: ArrayBuffer, kind: "pdf" | "docx" | "text"): Promise<string> {
  if (kind === "text") return new TextDecoder().decode(buffer);
  if (kind === "docx") {
    // mammoth is a CommonJS package, so its functions may sit on the default export.
    const mod = (await import("mammoth")) as unknown as { extractRawText?: Mammoth; default?: { extractRawText: Mammoth } };
    const extractRawText = mod.extractRawText ?? mod.default!.extractRawText;
    const { value } = await extractRawText({ buffer: Buffer.from(buffer) });
    return value;
  }
  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(buffer));
  const { text } = await extractText(pdf, { mergePages: true });
  const out = Array.isArray(text) ? text.join("\n") : text;
  if (out.trim().length < 50) {
    throw new Error("This PDF has almost no readable text. It may be a scanned image. Upload a DOCX or a text-based PDF instead.");
  }
  return out;
}
