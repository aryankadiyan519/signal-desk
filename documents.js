import { extractText, getDocumentProxy } from "unpdf";
import mammoth from "mammoth";

const MAX_CHARS = 60000;

async function readOne({ name, data }) {
  const buffer = Buffer.from(data, "base64");
  const type = name.toLowerCase().split(".").pop();
  if (type === "pdf") return (await extractText(await getDocumentProxy(new Uint8Array(buffer)), { mergePages: true })).text;
  if (type === "docx") return (await mammoth.extractRawText({ buffer })).value;
  if (["txt", "md", "csv"].includes(type)) return buffer.toString("utf8");
  throw new Error(`${name}: use PDF, Word (.docx), .txt, .md or .csv`);
}

// Turns typed text and uploaded files into one list of sources
export async function readSources(typed, files = []) {
  const sources = typed?.trim() ? [{ source: "What you typed", text: typed.trim() }] : [];
  for (const file of files) {
    let text;
    try {
      text = (await readOne(file)).trim();
    } catch (error) {
      throw new Error(error.message.startsWith(file.name) ? error.message : `${file.name} couldn't be opened. Is it damaged or password protected?`);
    }
    if (text.length < 20) throw new Error(`${file.name} has no readable text. If it's a scan, paste the text instead`);
    sources.push({ source: file.name, text });
  }
  const total = sources.reduce((sum, s) => sum + s.text.length, 0);
  if (total > MAX_CHARS) throw new Error(`That's too much text (${total.toLocaleString()} characters). Keep it under ${MAX_CHARS.toLocaleString()}`);
  return sources;
}
