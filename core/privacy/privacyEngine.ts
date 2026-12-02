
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

interface RedactionCounter {
  count: number;
}

const REDACTION_MARKERS: Record<SecretCategory, string> = {
  'api-key': '[REDACTED_API_KEY]',
  'auth-token': '[REDACTED_TOKEN]',
  'password-assignment': '[REDACTED_PASSWORD]',
  'database-connection-string':
    '[REDACTED_DB_CONNECTION_STRING]',
  'private-key': '[REDACTED_PRIVATE_KEY]',
  'credential-url': '[REDACTED_CREDENTIAL_URL]',
};

const SENSITIVE_KEY_GROUPS: Record<
  SecretCategory,
  readonly string[]
> = {
  'api-key': [
    'api_key',
    'x_api_key',
    'access_key',
    'access_key_id',
    'aws_access_key_id',
    'openai_api_key',
    'anthropic_api_key',
    'gemini_api_key',
    'google_api_key',
    'stripe_secret_key',
  ],

  'auth-token': [
    'token',
    'api_token',
    'auth_token',
    'access_token',
    'refresh_token',
    'id_token',
    'session_token',
    'authorization',
    'github_token',
    'github_pat',
    'npm_token',
    'slack_token',
    'aws_session_token',
    'bearer_token',
  ],

  'password-assignment': [
    'password',
    'passwd',
    'pwd',
    'secret',
    'client_secret',
    'secret_key',
    'db_password',
    'database_password',
    'redis_password',
    'aws_secret_access_key',
    'session_secret',
    'jwt_secret',
    'signing_key',
    'webhook_secret',
    'encryption_key',
  ],

  'database-connection-string': [
    'database_url',
    'database_uri',
    'connection_string',
    'db_url',
    'db_uri',
    'mongodb_uri',
    'mongodb_url',
    'postgres_url',
    'postgresql_url',
    'mysql_url',
    'redis_url',
    'redis_uri',
  ],

  'private-key': [
    'private_key',
    'ssh_private_key',
  ],

  'credential-url': [
    'credential_url',
  ],
};

/**
 * Normalizes snake_case, camelCase, kebab-case
 * and uppercase environment variable names.
 */
function normalizeSensitiveKey(key: string): string {
  return key
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[_-]/g, '');
}

const SENSITIVE_KEY_MAP = new Map<
  string,
  SecretCategory
>();

const assignmentKeyPatterns: string[] = [];

for (const [category, keys] of Object.entries(
  SENSITIVE_KEY_GROUPS,
) as Array<[SecretCategory, readonly string[]]>) {
  for (const key of keys) {
    SENSITIVE_KEY_MAP.set(
      normalizeSensitiveKey(key),
      category,
    );

    assignmentKeyPatterns.push(
      key.replace(/_/g, '[_-]?'),
    );
  }
}

// Prefer longer key names before shorter aliases.
assignmentKeyPatterns.sort(
  (a, b) => b.length - a.length,
);

const ASSIGNMENT_KEY_PATTERN =
  assignmentKeyPatterns.join('|');

/**
 * Supports quoted values, escaped characters,
 * inline code values and ordinary assignments.
 */
const ASSIGNMENT_VALUE_PATTERN =
  /"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'|`[^`\r\n]*`|(?:Bearer|Basic)\s+(?:\[REDACTED_TOKEN\]|[^\s"'`,;{}()<>]+)|[^\s"'`,;{}()<>]+/
    .source;

const SECRET_ASSIGNMENT_PATTERN = new RegExp(
  String.raw`(?<![\w-])(["']?(${ASSIGNMENT_KEY_PATTERN})["']?[ \t]*[:=][ \t]*)(${ASSIGNMENT_VALUE_PATTERN})`,
  'gi',
);

/**
 * Standalone credential detection.
 *
 * More specific patterns are evaluated before
 * generic credential assignments.
 */
const SECRET_RULES: readonly SecretRule[] = [
  {
    category: 'private-key',

    pattern:
      /-----BEGIN ((?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY)-----[\s\S]*?-----END \1-----/g,

    replacement:
      REDACTION_MARKERS['private-key'],
  },

  {
    category: 'database-connection-string',

    pattern:
      /\b(?:postgres|postgresql|mongodb(?:\+srv)?|mysql|mariadb|redis|rediss|mssql|amqp|amqps):\/\/[^\s/@<>"'`]+@[^\s<>"'`),;]+/gi,

    replacement:
      REDACTION_MARKERS[
      'database-connection-string'
      ],
  },

  {
    category: 'credential-url',

    pattern:
      /\bhttps?:\/\/[^\s/@<>"'`]+@[^\s<>"'`),;]+/gi,

    replacement:
      REDACTION_MARKERS['credential-url'],
  },

  {
    category: 'auth-token',

    pattern:
      /\bBearer\s+[a-zA-Z0-9._~+/-]+=*/gi,

    replacement:
      'Bearer [REDACTED_TOKEN]',
  },

  {
    category: 'auth-token',

    pattern:
      /\bBasic\s+[a-zA-Z0-9+/]{8,}={0,2}/gi,

    replacement:
      'Basic [REDACTED_TOKEN]',
  },

  {
    category: 'auth-token',

    pattern:
      /\beyJ[a-zA-Z0-9_-]{5,}\.[a-zA-Z0-9_-]{2,}\.[a-zA-Z0-9_-]{2,}(?![a-zA-Z0-9_-])/g,

    replacement:
      REDACTION_MARKERS['auth-token'],
  },

  {
    category: 'api-key',

    pattern:
      /\bsk-[a-zA-Z0-9_-]{16,}(?![a-zA-Z0-9_-])/g,

    replacement:
      REDACTION_MARKERS['api-key'],
  },

  {
    category: 'api-key',

    pattern:
      /\bAIza[a-zA-Z0-9_-]{20,}(?![a-zA-Z0-9_-])/g,

    replacement:
      REDACTION_MARKERS['api-key'],
  },

  {
    category: 'api-key',

    pattern:
      /\b(?:ghp|gho|ghu|ghs|ghr)_[a-zA-Z0-9]{20,}\b/g,

    replacement:
      REDACTION_MARKERS['api-key'],
  },

  {
    category: 'api-key',

    pattern:
      /\bgithub_pat_[a-zA-Z0-9_]{20,}\b/g,

    replacement:
      REDACTION_MARKERS['api-key'],
  },

  {
    category: 'api-key',

    pattern:
      /\b(?:sk|rk)_(?:live|test)_[a-zA-Z0-9]{12,}\b/g,

    replacement:
      REDACTION_MARKERS['api-key'],
  },

  {
    category: 'auth-token',

    pattern:
      /\bxox[baprs]-[a-zA-Z0-9-]{10,}(?![a-zA-Z0-9-])/g,

    replacement:
      REDACTION_MARKERS['auth-token'],
  },

  {
    category: 'api-key',

    pattern:
      /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g,

    replacement:
      REDACTION_MARKERS['api-key'],
  },
];

export const PRIVACY_DETECTION_DISCLAIMER =
  'Pattern-based secret detection is heuristic and cannot guarantee finding every secret. Review redacted output before sharing it.';

/**
 * Identifies already-redacted values.
 *
 * Prevents repeated processing from replacing
 * existing placeholders unnecessarily.
 */
function isRedactedValue(value: string): boolean {
  return /^(?:(?:Bearer|Basic)\s+)?\[REDACTED(?:_[A-Z_]+)?\]$/i.test(
    value,
  );
}

/**
 * Records a privacy-safe finding.
 *
 * Never stores any characters from the detected
 * original secret in the redaction manifest.
 */
function createSecretFinding(
  category: SecretCategory,
  replacement: string,
): SecretFinding {
  return {
    category,
    matchPreview: '[REDACTED]',
    replacement,
  };
}

/**
 * Redacts assignment-style credentials while
 * preserving the original key, separator and quotes.
 */
function redactSecretAssignments(
  input: string,
  findings: SecretFinding[],
): string {
  return input.replace(
    SECRET_ASSIGNMENT_PATTERN,

    (
      match: string,
      prefix: string,
      key: string,
      rawValue: string,
      offset: number,
      source: string,
    ): string => {
      const category = SENSITIVE_KEY_MAP.get(
        normalizeSensitiveKey(key),
      );

      if (!category) {
        return match;
      }

      const firstCharacter = rawValue[0];

      const quote =
        firstCharacter === '"' ||
          firstCharacter === "'" ||
          firstCharacter === '`'
          ? firstCharacter
          : '';

      const isQuoted =
        quote !== '' &&
        rawValue.endsWith(quote);

      const value = isQuoted
        ? rawValue.slice(1, -1)
        : rawValue;

      if (
        value.length === 0 ||
        isRedactedValue(value) ||
        (
          !isQuoted &&
          isRedactedValue(
            value.replace(/[.!?]+$/g, ''),
          )
        )
      ) {
        return match;
      }

      // Exempt only narrow unquoted code expressions, never quoted values or
      // recognized credential formats (standalone rules already ran).
      const linePrefix = source.slice(source.lastIndexOf('\n', offset - 1) + 1, offset);
      const after = source.slice(offset + match.length);
      if (!isQuoted && /^(?:\s*[,;)}]|[ \t]*(?:\r?\n|$))/.test(after)) {
        if (/^process\.env\.[A-Z_][A-Z0-9_]*$/.test(value) &&
          (/\b(?:const|let|var)\s+$/.test(linePrefix) || prefix.trimEnd().endsWith(':'))) return match;
        if (/^req\.cookies(?:\?\.|\.)[a-zA-Z_$][\w$]*$/.test(value) && /\b(?:const|let|var)\s+$/.test(linePrefix)) return match;
        if (/^(?:string|number|boolean|unknown|never|any)$/.test(value) && prefix.trimEnd().endsWith(':') &&
          /\bfunction\s+[\w$]+\s*\([^)]*$/.test(linePrefix)) return match;
      }

      const replacement =
        REDACTION_MARKERS[category];

      findings.push(
        createSecretFinding(
          category,
          replacement,
        ),
      );

      if (isQuoted) {
        return `${prefix}${quote}${replacement}${quote}`;
      }

      return `${prefix}${replacement}`;
    },
  );
}

/**
 * Detects likely secrets and returns a redacted
 * string and a privacy-safe redaction manifest.
 *
 * Does not mutate the original string.
 */
export function redactSensitiveText(
  input: string,
): RedactionResult {
  let redactedText = input;

  const findings: SecretFinding[] = [];

  for (const rule of SECRET_RULES) {
    redactedText = redactedText.replace(
      rule.pattern,
      () => {
        findings.push(
          createSecretFinding(
            rule.category,
            rule.replacement,
          ),
        );

        return rule.replacement;
      },
    );
  }

  redactedText = redactSecretAssignments(
    redactedText,
    findings,
  );

  return {
    redactedText,
    findings,
    disclaimer:
      PRIVACY_DETECTION_DISCLAIMER,
  };
}

/**
 * Redacts a structured sensitive field based on
 * its key, even when the value does not match
 * a recognizable credential format.
 */
function redactSensitiveField(
  value: unknown,
  category: SecretCategory,
  counter: RedactionCounter,
): unknown {
  if (
    value === null ||
    value === undefined ||
    value === ''
  ) {
    return value;
  }

  if (
    typeof value === 'string' &&
    isRedactedValue(value)
  ) {
    return value;
  }

  counter.count += 1;

  return REDACTION_MARKERS[category];
}

/**
 * Prevents data loss when multiple sensitive
 * object keys become the same redacted key.
 */
function createUniqueRedactedKey(
  baseKey: string,
  usedKeys: ReadonlySet<string>,
): string {
  if (!usedKeys.has(baseKey)) {
    return baseKey;
  }

  let suffix = 2;

  let candidate =
    `${baseKey}_${String(suffix)}`;

  while (usedKeys.has(candidate)) {
    suffix += 1;

    candidate =
      `${baseKey}_${String(suffix)}`;
  }

  return candidate;
}

/**
 * Recursively redacts JSON values, credential
 * fields and secrets embedded in object keys.
 *
 * Builds new objects instead of mutating
 * the original CIR data.
 */
function redactValueRecursively(
  value: unknown,
  counter: RedactionCounter,
): unknown {
  if (typeof value === 'string') {
    const result = redactSensitiveText(value);

    counter.count += result.findings.length;

    return result.redactedText;
  }

  if (Array.isArray(value)) {
    return value.map(
      (item: unknown) =>
        redactValueRecursively(
          item,
          counter,
        ),
    );
  }

  if (
    value !== null &&
    typeof value === 'object'
  ) {
    const entries: Array<[string, unknown]> = [];

    const usedKeys = new Set<string>();

    for (const [key, fieldValue] of
      Object.entries(
        value as Record<string, unknown>,
      )) {
      const redactedKey =
        redactSensitiveText(key);

      counter.count +=
        redactedKey.findings.length;

      const safeKey = createUniqueRedactedKey(
        redactedKey.redactedText,
        usedKeys,
      );

      usedKeys.add(safeKey);

      const category = SENSITIVE_KEY_MAP.get(
        normalizeSensitiveKey(key),
      );

      const safeValue = category
        ? redactSensitiveField(
          fieldValue,
          category,
          counter,
        )
        : redactValueRecursively(
          fieldValue,
          counter,
        );

      entries.push([
        safeKey,
        safeValue,
      ]);
    }

    // Object.fromEntries safely constructs own
    // properties, including "__proto__" keys.
    return Object.fromEntries(entries);
  }

  return value;
}

/**
 * Serializes JSON and explicitly rejects values
 * that cannot produce a JSON document.
 */
function serializeJson(value: unknown): string {
  const json: unknown = JSON.stringify(
    value,
    null,
    2,
  );

  if (typeof json !== 'string') {
    throw new Error(
      'Provided value cannot be serialized as JSON.',
    );
  }

  return json;
}

/**
 * Exports raw, unredacted CIR JSON.
 *
 * The caller must display an explicit warning
 * and obtain confirmation before sharing it.
 */
export function exportRawCIRJson(
  cir: unknown,
): {
  json: string;
  warning: string;
} {
  return {
    json: serializeJson(cir),

    warning:
      'Unredacted export: may contain sensitive tokens or private conversation data.',
  };
}

/**
 * Exports privacy-filtered CIR JSON.
 *
 * Normalizes input to its JSON representation,
 * redacts sensitive values and keys, and returns
 * a separate document without mutating the source.
 */
export function exportRedactedCIRJson(
  cir: unknown,
): {
  json: string;
  redactionCount: number;
  disclaimer: string;
} {
  const serialized = serializeJson(cir);

  const jsonValue: unknown =
    JSON.parse(serialized);

  const counter: RedactionCounter = {
    count: 0,
  };

  const redacted =
    redactValueRecursively(
      jsonValue,
      counter,
    );

  return {
    json: serializeJson(redacted),

    redactionCount: counter.count,

    disclaimer:
      PRIVACY_DETECTION_DISCLAIMER,
  };
}
