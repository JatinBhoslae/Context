
import { describe, expect, it } from 'vitest';

import {
    redactSensitiveText,
    exportRawCIRJson,
    exportRedactedCIRJson,
    PRIVACY_DETECTION_DISCLAIMER,
} from '../../core/privacy/privacyEngine';

describe('Expanded Privacy Engine', () => {
    describe('Standalone Credential Detection', () => {
        it.each([
            [
                'sk-1234567890abcdef123456',
                '[REDACTED_API_KEY]',
            ],
            [
                'sk-proj-1234567890abcdef123456',
                '[REDACTED_API_KEY]',
            ],
            [
                'sk-ant-api03-1234567890abcdef123456',
                '[REDACTED_API_KEY]',
            ],
            [
                'AIza1234567890abcdefghijklmnop',
                '[REDACTED_API_KEY]',
            ],
            [
                'ghp_1234567890abcdefghijklmnop',
                '[REDACTED_API_KEY]',
            ],
            [
                'github_pat_1234567890abcdefghijklmnop',
                '[REDACTED_API_KEY]',
            ],
            [
                'sk_test_1234567890abcdefghijklmnop',
                '[REDACTED_API_KEY]',
            ],
            [
                ['rk', 'live', 'fixture'.repeat(4)].join('_'),
                '[REDACTED_API_KEY]',
            ],
            [
                ['xoxb', 'fixture', 'example'.repeat(3)].join('-'),
                '[REDACTED_TOKEN]',
            ],
            [
                'AKIA1234567890ABCDEF',
                '[REDACTED_API_KEY]',
            ],
        ])(
            'redacts the synthetic credential %s',
            (credential, expectedReplacement) => {
                const result = redactSensitiveText(
                    credential,
                );

                expect(result.redactedText).toBe(
                    expectedReplacement,
                );

                expect(result.findings).toHaveLength(1);

                expect(result.redactedText).not.toContain(
                    credential,
                );
            },
        );

        it('redacts Bearer authorization tokens', () => {
            const result = redactSensitiveText(
                'Bearer abcdef1234567890',
            );

            expect(result.redactedText).toBe(
                'Bearer [REDACTED_TOKEN]',
            );

            expect(
                result.findings[0]?.category,
            ).toBe('auth-token');
        });

        it('redacts Basic authorization credentials', () => {
            const result = redactSensitiveText(
                'Basic dXNlcjpwYXNzd29yZA==',
            );

            expect(result.redactedText).toBe(
                'Basic [REDACTED_TOKEN]',
            );
        });

        it('redacts JWT-shaped credentials', () => {
            const token =
                'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.exampleSignature';

            const result = redactSensitiveText(token);

            expect(result.redactedText).toBe(
                '[REDACTED_TOKEN]',
            );

            expect(result.findings).toHaveLength(1);
        });

        it.each([
            'PRIVATE KEY',
            'RSA PRIVATE KEY',
            'EC PRIVATE KEY',
            'OPENSSH PRIVATE KEY',
            'ENCRYPTED PRIVATE KEY',
            'DSA PRIVATE KEY',
        ])(
            'redacts complete %s blocks',
            (keyType) => {
                const original = [
                    `-----BEGIN ${keyType}-----`,
                    'synthetic-private-key-material',
                    `-----END ${keyType}-----`,
                ].join('\n');

                const result = redactSensitiveText(
                    original,
                );

                expect(result.redactedText).toBe(
                    '[REDACTED_PRIVATE_KEY]',
                );

                expect(result.findings).toHaveLength(1);

                expect(result.redactedText).not.toContain(
                    'synthetic-private-key-material',
                );
            },
        );
    });

    describe('Connection String Detection', () => {
        it.each([
            'postgres://admin:demo123@localhost:5432/db',
            'postgresql://admin:demo123@localhost:5432/db',
            'mongodb://admin:demo123@localhost:27017/db',
            'mongodb+srv://admin:demo123@example.net/db',
            'mysql://admin:demo123@localhost:3306/db',
            'mariadb://admin:demo123@localhost:3306/db',
            'redis://:demo123@localhost:6379',
            'rediss://:demo123@example.net:6379',
            'mssql://admin:demo123@example.net/db',
            'amqp://admin:demo123@example.net',
            'amqps://admin:demo123@example.net',
        ])(
            'redacts credential-bearing connection strings',
            (connectionString) => {
                const result = redactSensitiveText(
                    connectionString,
                );

                expect(result.redactedText).toBe(
                    '[REDACTED_DB_CONNECTION_STRING]',
                );

                expect(result.findings).toHaveLength(1);

                expect(result.redactedText).not.toContain(
                    'demo123',
                );
            },
        );

        it('redacts credentials embedded in HTTP URLs', () => {
            const result = redactSensitiveText(
                'https://admin:demo123@example.net/resource',
            );

            expect(result.redactedText).toBe(
                '[REDACTED_CREDENTIAL_URL]',
            );
        });

        it('redacts percent-encoded URL credentials', () => {
            const result = redactSensitiveText(
                'https://admin:p%40ssword@example.net/resource',
            );

            expect(result.redactedText).toBe(
                '[REDACTED_CREDENTIAL_URL]',
            );
        });

        it('preserves URLs without embedded credentials', () => {
            const original =
                'Visit https://example.net/documentation';

            const result = redactSensitiveText(original);

            expect(result.redactedText).toBe(original);
            expect(result.findings).toEqual([]);
        });

        it('preserves standalone database URLs without credentials', () => {
            const original =
                'mongodb://localhost:27017/contextos';

            const result = redactSensitiveText(original);

            expect(result.redactedText).toBe(original);
            expect(result.findings).toEqual([]);
        });
    });

    describe('Assignment-Based Redaction', () => {
        it.each([
            [
                'password=example123',
                'password=[REDACTED_PASSWORD]',
            ],
            [
                'DB_PASSWORD=example123',
                'DB_PASSWORD=[REDACTED_PASSWORD]',
            ],
            [
                'OPENAI_API_KEY=example123',
                'OPENAI_API_KEY=[REDACTED_API_KEY]',
            ],
            [
                'apiKey=example123',
                'apiKey=[REDACTED_API_KEY]',
            ],
            [
                'client-secret=example123',
                'client-secret=[REDACTED_PASSWORD]',
            ],
            [
                'refreshToken=example123',
                'refreshToken=[REDACTED_TOKEN]',
            ],
            [
                'JWT_SECRET=example123',
                'JWT_SECRET=[REDACTED_PASSWORD]',
            ],
            [
                'AWS_SECRET_ACCESS_KEY=example123',
                'AWS_SECRET_ACCESS_KEY=[REDACTED_PASSWORD]',
            ],
            [
                'DATABASE_URL=example123',
                'DATABASE_URL=[REDACTED_DB_CONNECTION_STRING]',
            ],
        ])(
            'preserves the credential assignment key',
            (original, expected) => {
                const result = redactSensitiveText(
                    original,
                );

                expect(result.redactedText).toBe(expected);

                expect(result.redactedText).not.toContain(
                    'example123',
                );

                expect(result.redactedText).not.toContain(
                    '$1',
                );
            },
        );

        it('redacts double-quoted passwords containing spaces', () => {
            const result = redactSensitiveText(
                'DB_PASSWORD = "my secret password"',
            );

            expect(result.redactedText).toBe(
                'DB_PASSWORD = "[REDACTED_PASSWORD]"',
            );
        });

        it('redacts single-quoted credential values', () => {
            const result = redactSensitiveText(
                "client_secret: 'my secret value'",
            );

            expect(result.redactedText).toBe(
                "client_secret: '[REDACTED_PASSWORD]'",
            );
        });

        it('redacts credentials enclosed in inline code', () => {
            const result = redactSensitiveText(
                'password=`my secret password`',
            );

            expect(result.redactedText).toBe(
                'password=`[REDACTED_PASSWORD]`',
            );
        });

        it('handles escaped quotes in credential values', () => {
            const original =
                'password="example\\"secret"';

            const result = redactSensitiveText(original);

            expect(result.redactedText).toBe(
                'password="[REDACTED_PASSWORD]"',
            );
        });

        it('redacts secrets in valid JSON text without breaking JSON syntax', () => {
            const original = JSON.stringify({
                password: 'example123',
                apiKey: 'example456',
                enabled: true,
            });

            const result = redactSensitiveText(original);

            const parsed: unknown = JSON.parse(
                result.redactedText,
            );

            expect(parsed).toEqual({
                password: '[REDACTED_PASSWORD]',
                apiKey: '[REDACTED_API_KEY]',
                enabled: true,
            });
        });

        it('preserves empty quoted credential assignments', () => {
            const original = [
                'PASSWORD=""',
                "API_KEY=''",
            ].join('\n');

            const result = redactSensitiveText(original);

            expect(result.redactedText).toBe(original);
            expect(result.findings).toEqual([]);
        });

        it('preserves unrelated environment variables', () => {
            const original = [
                'NODE_ENV=development',
                'PORT=3000',
                'DATABASE_NAME=contextos',
                'FEATURE_ENABLED=true',
            ].join('\n');

            const result = redactSensitiveText(original);

            expect(result.redactedText).toBe(original);
            expect(result.findings).toEqual([]);
        });

        it('does not consume the next line after an empty assignment', () => {
            const original = [
                'PASSWORD=',
                'PORT=3000',
            ].join('\n');

            const result = redactSensitiveText(original);

            expect(result.redactedText).toBe(original);
            expect(result.findings).toEqual([]);
        });
    });

    describe('Privacy-Safe Redaction Manifest', () => {
        it('never exposes original secret fragments in findings', () => {
            const credential =
                'sk-1234567890abcdef123456';

            const result = redactSensitiveText(
                credential,
            );

            expect(result.findings).toHaveLength(1);

            expect(result.findings[0]).toEqual({
                category: 'api-key',
                matchPreview: '[REDACTED]',
                replacement: '[REDACTED_API_KEY]',
            });

            const serialized = JSON.stringify(
                result.findings,
            );

            expect(serialized).not.toContain(credential);
            expect(serialized).not.toContain('sk-123');
        });

        it('does not expose database usernames or passwords in findings', () => {
            const result = redactSensitiveText(
                'mongodb+srv://exampleAdmin:examplePassword@example.net/db',
            );

            const serialized = JSON.stringify(
                result.findings,
            );

            expect(serialized).not.toContain(
                'exampleAdmin',
            );

            expect(serialized).not.toContain(
                'examplePassword',
            );

            expect(serialized).not.toContain(
                'example.net',
            );
        });

        it('reports the privacy detection disclaimer', () => {
            const result = redactSensitiveText(
                'password=example123',
            );

            expect(result.disclaimer).toBe(
                PRIVACY_DETECTION_DISCLAIMER,
            );

            expect(result.disclaimer).toContain(
                'cannot guarantee',
            );
        });

        it('does not mutate the original input string', () => {
            const original =
                'password=example123';

            const result = redactSensitiveText(original);

            expect(original).toBe(
                'password=example123',
            );

            expect(result.redactedText).not.toBe(
                original,
            );
        });
    });

    describe('Redaction Idempotence', () => {
        it('does not redact existing placeholders again', () => {
            const original = [
                'API_KEY=[REDACTED_API_KEY]',
                'PASSWORD="[REDACTED_PASSWORD]"',
                'Bearer [REDACTED_TOKEN]',
                '[REDACTED_DB_CONNECTION_STRING]',
                '[REDACTED_PRIVATE_KEY]',
                '[REDACTED_CREDENTIAL_URL]',
            ].join('\n');

            const result = redactSensitiveText(original);

            expect(result.redactedText).toBe(original);
            expect(result.findings).toEqual([]);
        });

        it('produces identical output when redaction is repeated', () => {
            const original = [
                'API_KEY=sk-1234567890abcdef123456',
                'PASSWORD="my secret password"',
                'mongodb+srv://admin:demo123@example.net/db',
                'Bearer abcdef1234567890',
            ].join('\n');

            const first = redactSensitiveText(original);

            const second = redactSensitiveText(
                first.redactedText,
            );

            expect(first.findings.length).toBeGreaterThan(
                0,
            );

            expect(second.redactedText).toBe(
                first.redactedText,
            );

            expect(second.findings).toEqual([]);
        });

        it('preserves existing redaction markers followed by punctuation', () => {
            const original =
                'api_key=[REDACTED_API_KEY].';

            const result = redactSensitiveText(original);

            expect(result.redactedText).toBe(original);
            expect(result.findings).toEqual([]);
        });
    });

    describe('Recursive JSON Privacy', () => {
        it('redacts nested sensitive fields with arbitrary values', () => {
            const original = {
                name: 'ContextOS',
                config: {
                    apiKey: 'example123',
                    clientSecret: 'example456',
                    refreshToken: 'example789',
                    databaseUrl: 'example-connection',
                    enabled: true,
                    retries: 3,
                },
            };

            const result = exportRedactedCIRJson(original);

            const parsed: unknown = JSON.parse(
                result.json,
            );

            expect(parsed).toEqual({
                name: 'ContextOS',
                config: {
                    apiKey: '[REDACTED_API_KEY]',
                    clientSecret: '[REDACTED_PASSWORD]',
                    refreshToken: '[REDACTED_TOKEN]',
                    databaseUrl:
                        '[REDACTED_DB_CONNECTION_STRING]',
                    enabled: true,
                    retries: 3,
                },
            });

            expect(result.redactionCount).toBe(4);
        });

        it('redacts secrets inside nested arrays', () => {
            const original = {
                messages: [
                    {
                        role: 'user',
                        content:
                            'Use sk-1234567890abcdef123456',
                    },
                    {
                        role: 'assistant',
                        content: 'Normal response',
                    },
                    {
                        password: 'example123',
                    },
                ],
            };

            const result = exportRedactedCIRJson(original);

            const parsed: unknown = JSON.parse(
                result.json,
            );

            expect(parsed).toEqual({
                messages: [
                    {
                        role: 'user',
                        content:
                            'Use [REDACTED_API_KEY]',
                    },
                    {
                        role: 'assistant',
                        content: 'Normal response',
                    },
                    {
                        password: '[REDACTED_PASSWORD]',
                    },
                ],
            });

            expect(result.redactionCount).toBe(2);
        });

        it('redacts sensitive object keys without overwriting colliding entries', () => {
            const original = {
                'sk-1234567890abcdef123456': 'first',
                'sk-abcdefghijklmnopqrstuv': 'second',
                '[REDACTED_API_KEY]': 'third',
            };

            const result = exportRedactedCIRJson(original);

            const parsed: unknown = JSON.parse(
                result.json,
            );

            expect(parsed).toEqual({
                '[REDACTED_API_KEY]': 'first',
                '[REDACTED_API_KEY]_2': 'second',
                '[REDACTED_API_KEY]_3': 'third',
            });

            expect(result.redactionCount).toBe(2);

            expect(result.json).not.toContain(
                'sk-1234567890abcdef123456',
            );

            expect(result.json).not.toContain(
                'sk-abcdefghijklmnopqrstuv',
            );
        });

        it('safely preserves own __proto__ properties without prototype pollution', () => {
            const original: unknown = JSON.parse(
                '{"__proto__":{"contextosPolluted":true},"password":"example123"}',
            );

            const result = exportRedactedCIRJson(original);

            const parsed: unknown = JSON.parse(
                result.json,
            );

            const expected: unknown = JSON.parse(
                '{"__proto__":{"contextosPolluted":true},"password":"[REDACTED_PASSWORD]"}',
            );

            expect(parsed).toEqual(expected);

            expect(
                Object.prototype.hasOwnProperty.call(
                    Object.prototype,
                    'contextosPolluted',
                ),
            ).toBe(false);
        });

        it('preserves null and empty sensitive fields', () => {
            const original = {
                password: null,
                apiKey: '',
                accessToken: '',
                enabled: false,
            };

            const result = exportRedactedCIRJson(original);

            const parsed: unknown = JSON.parse(
                result.json,
            );

            expect(parsed).toEqual(original);
            expect(result.redactionCount).toBe(0);
        });

        it('does not mutate the original nested object', () => {
            const original = {
                config: {
                    password: 'example123',
                    apiKey: 'example456',
                },
                items: [
                    {
                        token: 'example789',
                    },
                ],
            };

            const snapshot = JSON.stringify(original);

            const result = exportRedactedCIRJson(original);

            expect(JSON.stringify(original)).toBe(
                snapshot,
            );

            expect(result.json).not.toContain(
                'example123',
            );

            expect(result.json).not.toContain(
                'example456',
            );

            expect(result.json).not.toContain(
                'example789',
            );
        });

        it('produces idempotent structured redaction', () => {
            const original = {
                password: 'example123',
                config: {
                    apiKey: 'example456',
                },
            };

            const first = exportRedactedCIRJson(original);

            const redactedValue: unknown = JSON.parse(
                first.json,
            );

            const second = exportRedactedCIRJson(
                redactedValue,
            );

            expect(second.json).toBe(first.json);
            expect(second.redactionCount).toBe(0);
        });

        it('returns a valid JSON document for primitive input', () => {
            const result = exportRedactedCIRJson(
                'sk-1234567890abcdef123456',
            );

            const parsed: unknown = JSON.parse(
                result.json,
            );

            expect(parsed).toBe(
                '[REDACTED_API_KEY]',
            );

            expect(result.redactionCount).toBe(1);
        });
    });

    describe('Raw and Redacted Export Safety', () => {
        it('preserves raw export content and returns an explicit warning', () => {
            const original = {
                password: 'example123',
            };

            const result = exportRawCIRJson(original);

            const parsed: unknown = JSON.parse(
                result.json,
            );

            expect(parsed).toEqual(original);

            expect(result.warning).toContain(
                'Unredacted export',
            );

            expect(result.warning).toContain(
                'sensitive',
            );
        });

        it('keeps raw and redacted JSON outputs distinct', () => {
            const original = {
                apiKey: 'example123',
            };

            const raw = exportRawCIRJson(original);

            const redacted = exportRedactedCIRJson(
                original,
            );

            expect(raw.json).toContain('example123');

            expect(redacted.json).not.toContain(
                'example123',
            );

            expect(raw.json).not.toBe(redacted.json);
            expect(redacted.redactionCount).toBe(1);
        });

        it('rejects undefined raw JSON exports', () => {
            expect(() =>
                exportRawCIRJson(undefined),
            ).toThrow(
                'Provided value cannot be serialized as JSON.',
            );
        });

        it('rejects undefined redacted JSON exports', () => {
            expect(() =>
                exportRedactedCIRJson(undefined),
            ).toThrow(
                'Provided value cannot be serialized as JSON.',
            );
        });

        it('rejects circular structures rather than producing incomplete JSON', () => {
            const circular: Record<string, unknown> = {};

            circular.self = circular;

            expect(() =>
                exportRawCIRJson(circular),
            ).toThrow();

            expect(() =>
                exportRedactedCIRJson(circular),
            ).toThrow();
        });
    });
});
