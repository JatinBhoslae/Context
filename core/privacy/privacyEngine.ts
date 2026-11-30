export type SecretCategory =
  | 'api-key'
  | 'auth-token'
  | 'password-assignment'
  | 'database-connection-string'
  | 'private-key'
  | 'credential-url';

export interface SecretFinding {
  category: SecretCategory;
  matchPreview: string;
  replacement: string;
}

export interface RedactionResult {
  redactedText: string;
  findings: SecretFinding[];
  disclaimer: string;
}

interface SecretRule {
  category: SecretCategory;
  pattern: RegExp;
  replacement: string;
}

const SECRET_RULES: SecretRule[] = [
  {
    category: 'private-key',
    pattern:
      /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g,
    replacement: '[REDACTED_PRIVATE_KEY]',
  },
  {
    category: 'api-key',
    pattern: /\b(?:sk-[a-zA-Z0-9]{16,}|AIza[0-9A-Za-z\-_]{20,}|ghp_[a-zA-Z0-9]{20,})\b/g,
    replacement: '[REDACTED_API_KEY]',
  },
  {
    category: 'auth-token',
    pattern: /\bBearer\s+[a-zA-Z0-9\-._~+/]+=*/gi,
    replacement: 'Bearer [REDACTED_TOKEN]',
  },
  {
    category: 'database-connection-string',
    pattern: /\b(?:postgres|postgresql|mongodb|mysql|redis):\/\/[^:\s]+:[^@\s]+@[^\s]+/gi,
    replacement: '[REDACTED_DB_CONNECTION_STRING]',
  },
  {
    category: 'credential-url',
    pattern: /https?:\/\/[^:\s/]+:[^@\s/]+@[^\s]+/gi,
    replacement: '[REDACTED_CREDENTIAL_URL]',
  },
  {
    category: 'password-assignment',
    pattern: /\b(password|passwd|secret|api_key|apikey)\s*[:=]\s*(['"]?)[^\s'"]{4,}\2/gi,
    replacement: '$1=[REDACTED]',
  },
];

export const PRIVACY_DETECTION_DISCLAIMER =
  'Pattern-based secret detection is heuristic and cannot guarantee finding every secret.';

/**
 * Detects likely secrets and returns redacted text + manifest without mutating the input.
 */
export function redactSensitiveText(input: string): RedactionResult {
  let redactedText = input;
  const findings: SecretFinding[] = [];

  for (const rule of SECRET_RULES) {
    redactedText = redactedText.replace(rule.pattern, (match) => {
      findings.push({
        category: rule.category,
        matchPreview: match.slice(0, 6) + '...',
        replacement: rule.replacement,
      });
      return rule.replacement;
    });
  }

  return {
    redactedText,
    findings,
    disclaimer: PRIVACY_DETECTION_DISCLAIMER,
  };
}

function redactValueRecursively(value: unknown, counter: { count: number }): unknown {
  if (typeof value === 'string') {
    const res = redactSensitiveText(value);
    counter.count += res.findings.length;
    return res.redactedText;
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactValueRecursively(item, counter));
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = redactValueRecursively(v, counter);
    }
    return out;
  }
  return value;
}

/**
 * Exports raw (unredacted) CIR JSON with an explicit warning.
 */
export function exportRawCIRJson(cir: unknown): {
  json: string;
  warning: string;
} {
  return {
    json: JSON.stringify(cir, null, 2),
    warning: 'Unredacted export: may contain sensitive tokens or private conversation data.',
  };
}

/**
 * Exports privacy-filtered CIR JSON by recursively redacting detected secrets
 * without mutating the original local CIR record.
 */
export function exportRedactedCIRJson(cir: unknown): {
  json: string;
  redactionCount: number;
  disclaimer: string;
} {
  const counter = { count: 0 };
  const redacted = redactValueRecursively(cir, counter);
  return {
    json: JSON.stringify(redacted, null, 2),
    redactionCount: counter.count,
    disclaimer: PRIVACY_DETECTION_DISCLAIMER,
  };
}
