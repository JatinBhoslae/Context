const textEncoder = new TextEncoder();

/**
 * Produces a deterministic JSON string by sorting object keys recursively.
 */
export function canonicalStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }

  if (Array.isArray(value)) {
    const items = value.map((item) => canonicalStringify(item));
    return `[${items.join(',')}]`;
  }

  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  const entries: string[] = [];

  for (const key of keys) {
    const entryValue = record[key];
    if (entryValue !== undefined) {
      entries.push(`${JSON.stringify(key)}:${canonicalStringify(entryValue)}`);
    }
  }

  return `{${entries.join(',')}}`;
}

/**
 * Computes a deterministic SHA-256 hex digest for a string.
 */
export async function computeContentHash(content: string): Promise<string> {
  const bytes = textEncoder.encode(content);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const view = new Uint8Array(digest);
  let hex = '';
  for (const byte of view) {
    hex += byte.toString(16).padStart(2, '0');
  }
  return hex;
}

/**
 * Computes a deterministic SHA-256 hex digest for any JSON-serializable value.
 */
export async function computeCanonicalHash(value: unknown): Promise<string> {
  return computeContentHash(canonicalStringify(value));
}
