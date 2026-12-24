export interface PngTextEntry {
  keyword: string;
  text: string;
}

export interface PngInfo {
  width: number;
  height: number;
  textEntries: PngTextEntry[];
}

export interface GenerationParameters {
  prompt: string;
  negativePrompt: string;
  settings: Array<{ key: string; value: string }>;
}

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const MAX_FILE_BYTES = 128 * 1024 * 1024;
const MAX_TEXT_BYTES = 2 * 1024 * 1024;

function findNullByte(bytes: Uint8Array, start: number, end: number): number {
  for (let i = start; i < end; i += 1) {
    if (bytes[i] === 0) return i;
  }
  return -1;
}

function decodePngText(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("latin1").decode(bytes);
  }
}

async function inflateText(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("Compressed PNG text is not supported by this browser.");
  }

  const input = new Uint8Array(bytes.length);
  input.set(bytes);
  const reader = new Blob([input.buffer])
    .stream()
    .pipeThrough(new DecompressionStream("deflate"))
    .getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX_TEXT_BYTES) {
      await reader.cancel();
      throw new Error("PNG text metadata exceeds the 2 MB safety limit.");
    }
    chunks.push(value);
  }

  const output = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.length;
  }
  return output;
}

async function readTextChunk(
  type: string,
  bytes: Uint8Array,
  start: number,
  end: number
): Promise<PngTextEntry | null> {
  if (end - start > MAX_TEXT_BYTES) {
    throw new Error("PNG text metadata exceeds the 2 MB safety limit.");
  }
  const keywordEnd = findNullByte(bytes, start, end);
  if (keywordEnd <= start || keywordEnd - start > 79) return null;

  const keyword = new TextDecoder("latin1").decode(bytes.subarray(start, keywordEnd));
  if (type === "tEXt") {
    return {
      keyword,
      text: decodePngText(bytes.subarray(keywordEnd + 1, end)),
    };
  }

  if (type === "zTXt") {
    const methodIndex = keywordEnd + 1;
    if (methodIndex >= end || bytes[methodIndex] !== 0) {
      throw new Error("Invalid compressed PNG text chunk.");
    }
    const text = await inflateText(bytes.subarray(methodIndex + 1, end));
    return { keyword, text: decodePngText(text) };
  }

  let cursor = keywordEnd + 1;
  if (cursor + 2 > end) throw new Error("Invalid international PNG text chunk.");
  const compressionFlag = bytes[cursor];
  const method = bytes[cursor + 1];
  if (compressionFlag > 1 || method !== 0) {
    throw new Error("Unsupported PNG text compression settings.");
  }
  const compressed = compressionFlag === 1;
  cursor += 2;
  const languageEnd = findNullByte(bytes, cursor, end);
  if (languageEnd < 0) throw new Error("Invalid PNG text language field.");
  cursor = languageEnd + 1;
  const translatedKeywordEnd = findNullByte(bytes, cursor, end);
  if (translatedKeywordEnd < 0) throw new Error("Invalid translated PNG text field.");
  cursor = translatedKeywordEnd + 1;

  let textBytes = bytes.subarray(cursor, end);
  if (compressed) {
    textBytes = await inflateText(textBytes);
  }
  return { keyword, text: new TextDecoder("utf-8").decode(textBytes) };
}

export async function readPngInfo(file: File): Promise<PngInfo> {
  if (file.size > MAX_FILE_BYTES) {
    throw new Error("PNG files must be smaller than 128 MB.");
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (
    bytes.length < PNG_SIGNATURE.length ||
    !PNG_SIGNATURE.every((byte, index) => bytes[index] === byte)
  ) {
    throw new Error("The selected file is not a valid PNG image.");
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const textEntries: PngTextEntry[] = [];
  let width = 0;
  let height = 0;
  let hasEnd = false;
  let offset = PNG_SIGNATURE.length;

  while (offset + 12 <= bytes.length) {
    const length = view.getUint32(offset);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    const chunkEnd = dataEnd + 4;
    if (chunkEnd > bytes.length) throw new Error("The PNG image contains a truncated chunk.");

    const type = new TextDecoder("ascii").decode(bytes.subarray(offset + 4, offset + 8));
    if (type === "IHDR") {
      if (length < 8) throw new Error("The PNG image has an invalid header.");
      width = view.getUint32(dataStart);
      height = view.getUint32(dataStart + 4);
    } else if (type === "tEXt" || type === "zTXt" || type === "iTXt") {
      const entry = await readTextChunk(type, bytes, dataStart, dataEnd);
      if (entry) textEntries.push(entry);
    }

    offset = chunkEnd;
    if (type === "IEND") {
      hasEnd = true;
      break;
    }
  }

  if (!hasEnd || width === 0 || height === 0) {
    throw new Error("The PNG image is incomplete or missing a valid header.");
  }
  return { width, height, textEntries };
}

export function parseGenerationParameters(text: string): GenerationParameters {
  const lines = text.split(/\r?\n/);
  const settingsIndex = lines.findIndex((line) =>
    /^\s*(?:Steps|Sampler|CFG scale|Seed|Size|Model hash|Denoising strength):/i.test(line)
  );
  const promptText = (settingsIndex >= 0 ? lines.slice(0, settingsIndex) : lines).join("\n").trim();
  const settingsText = settingsIndex >= 0 ? lines.slice(settingsIndex).join(", ") : "";
  const negativeMarker = /(?:^|\n)Negative prompt:/i.exec(promptText);
  const prompt = negativeMarker
    ? promptText.slice(0, negativeMarker.index).trim()
    : promptText;
  const negativePrompt = negativeMarker
    ? promptText.slice(negativeMarker.index + negativeMarker[0].length).trim()
    : "";
  const settings = settingsText
    .split(/,\s*(?=[^,\n:]{1,80}:\s*)/)
    .map((part) => {
      const separator = part.indexOf(":");
      return separator < 0
        ? null
        : {
            key: part.slice(0, separator).trim(),
            value: part.slice(separator + 1).trim(),
          };
    })
    .filter((entry): entry is { key: string; value: string } => Boolean(entry?.key));

  return { prompt, negativePrompt, settings };
}
