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
