import "server-only";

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
    const mammoth = await import("mammoth");
    const { value } = await mammoth.extractRawText({ buffer: Buffer.from(buffer) });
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
