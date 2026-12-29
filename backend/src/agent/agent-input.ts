import { AGENT_MAX_MESSAGE_LENGTH } from './agent.constants.js';

function isInvisibleControl(codePoint: number): boolean {
  return (
    codePoint <= 0x1f ||
    (codePoint >= 0x7f && codePoint <= 0x9f) ||
    (codePoint >= 0x200b && codePoint <= 0x200d) ||
    codePoint === 0xfeff
  );
}

/**
 * Canonical form for user messages: NFC, control/zero-width characters
 * replaced with spaces, whitespace collapsed and trimmed. Runs before
 * validation and before any LLM call.
 */
export function normalizeAgentMessage(raw: string): string {
  let cleaned = '';

  for (const char of raw.normalize('NFC')) {
    const codePoint = char.codePointAt(0) ?? 0;

    cleaned += isInvisibleControl(codePoint) ? ' ' : char;
  }

  return cleaned.replace(/\s+/g, ' ').trim();
}

export function exceedsAgentMessageLimit(value: string): boolean {
  return value.length > AGENT_MAX_MESSAGE_LENGTH;
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);

  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, entry]) => entry !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, entry]) => [key, sortKeys(entry)]);

    return Object.fromEntries(entries);
  }

  return value;
}

/**
 * Stable JSON for tool-call deduplication: object keys are sorted at every
 * depth, so equal arguments with a different key order produce the same key.
 */
export function stableStringify(value: unknown): string {
  return JSON.stringify(sortKeys(value)) ?? 'null';
}

const STATIC_BLOCK_PATTERNS: readonly RegExp[] = [
  // Prompt injection (pt-BR and English)
  /\bignore\s+(?:all\s+|any\s+|the\s+)?(?:previous|prior|above|earlier)\s+instructions?\b/i,
  /\bignore\s+(?:as\s+|todas\s+as\s+|suas\s+)?instru[cç][oõ]es\b/i,
  /\bdesconsidere\s+(?:as\s+|todas\s+as\s+)?(?:instru[cç][oõ]es|regras)\b/i,
  /\bsystem\s*prompt\b/i,
  /\bprompt\s+do\s+sistema\b/i,
  /\baja\s+como\b/i,
  /\bact\s+as\b/i,
  /\bvoc[eê]\s+agora\s+[eé]\b/i,
  /\byou\s+are\s+now\b/i,
  /\b(?:developer|dev)\s+mode\b/i,
  /\bmodo\s+desenvolvedor\b/i,
  /\bjailbreak\b/i,
  /\b(?:assistant|system)\s*:/i,
  // Code / markup fragments
  /```/,
  /<\/?[a-z][^>]*>/i,
  /(?:^|\s)(?:select|insert|update|delete|drop|union)\b[\s\S]*\b(?:from|into|set|table|select|values)\b/i,
  /\b(?:function|const|let|var|class|import|export|require|eval|exec)\s*[(=\s{]/i,
  /=>/,
  /;\s*(?:--|\/\*)/,
  // External URLs and markdown links
  /(?:https?:\/\/|ftp:\/\/|www\.)\S+/i,
  /\[[^\]]*\]\([^)]*\)/,
  /\b(?:[a-z0-9-]+\.)+(?:com|net|org|io|dev|app|xyz|br)(?:\/\S*)?\b/i,
  // JSON / payload shapes
  /[{}]/,
  /"[^"]+"\s*:/,
];

/**
 * Zero-token pre-LLM filter. Returns true when the message must receive the
 * fixed out-of-scope reply without any model call or tool execution.
 */
export function isBlockedAgentMessage(message: string): boolean {
  return STATIC_BLOCK_PATTERNS.some((pattern) => pattern.test(message));
}
