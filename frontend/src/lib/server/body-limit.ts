export class BodyTooLargeError extends Error {
  constructor() {
    super("body too large");
    this.name = "BodyTooLargeError";
  }
}

export class InvalidBodyError extends Error {
  constructor() {
    super("invalid body");
    this.name = "InvalidBodyError";
  }
}

/**
 * Reads a request body without buffering more than `maxBytes`.
 * Checks Content-Length first and also stops the stream when the real size
 * exceeds the limit (so a missing or false header cannot bypass it).
 */
export async function readBodyWithLimit(
  request: Request,
  maxBytes: number,
): Promise<string> {
  const declared = request.headers.get("content-length");

  if (declared !== null) {
    const trimmed = declared.trim();

    if (!/^\d+$/.test(trimmed) || Number(trimmed) > maxBytes) {
      throw new BodyTooLargeError();
    }
  }

  if (!request.body) return "";

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  for (;;) {
    const { done, value } = await reader.read();

    if (done) break;
    if (!value) continue;

    total += value.byteLength;

    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new BodyTooLargeError();
    }

    chunks.push(value);
  }

  const merged = new Uint8Array(total);
  let offset = 0;

  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return new TextDecoder().decode(merged);
}

export async function readJsonBody(
  request: Request,
  maxBytes: number,
): Promise<unknown> {
  const text = await readBodyWithLimit(request, maxBytes);

  if (!text) throw new InvalidBodyError();

  try {
    return JSON.parse(text);
  } catch {
    throw new InvalidBodyError();
  }
}
