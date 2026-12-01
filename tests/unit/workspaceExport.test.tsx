import * as settingsUtility from '../../utils/compilationSettings';
import { DEFAULT_SETTINGS } from '../../utils/storage';

import {
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from '@testing-library/react';

import {
    beforeEach,
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { App as WorkspaceApp } from '../../entrypoints/workspace/App';

import {
    computeContentHash,
} from '../../core/integrity/contentHash';


beforeEach(() => {
  vi.spyOn(settingsUtility, 'loadCompilationSettings').mockResolvedValue({ ...DEFAULT_SETTINGS });
});

const originalConfirmDescriptor = Object.getOwnPropertyDescriptor(window, 'confirm');
afterEach(() => {
  if (originalConfirmDescriptor) Object.defineProperty(window, 'confirm', originalConfirmDescriptor);
  else Reflect.deleteProperty(window, 'confirm');
});

function mockConfirm(value: boolean) {
  const confirm = vi.fn<(message?: string) => boolean>()
    .mockReturnValue(value);

  Object.defineProperty(window, 'confirm', {
    configurable: true,
    writable: true,
    value: confirm,
  });

  return confirm;
}

const SYNTHETIC_PASSWORD = 'demo12345';

const TEST_TRANSCRIPT = [
    'User: We will use React and PostgreSQL.',
    'Assistant: Understood.',
    `User: DB_PASSWORD="${SYNTHETIC_PASSWORD}"`,
    'Assistant: Keep credentials private.',
    'User: Continue with authentication.',
].join('\n');

/**
 * Intercepts the browser download boundary.
 *
 * The production compiler, privacy engine,
 * JSON serialization and hash calculation
 * remain real implementations.
 */
function mockBrowserDownloads() {
    const blobs: Blob[] = [];
    const filenames: string[] = [];

    const createObjectURL = vi
        .spyOn(URL, 'createObjectURL')
        .mockImplementation((object) => {
            if (!(object instanceof Blob)) {
                throw new Error(
                    'Expected an exported Blob.',
                );
            }

            blobs.push(object);

            return `blob:contextos-test/${String(blobs.length)}`;
        });

    const click = vi
        .spyOn(
            HTMLAnchorElement.prototype,
            'click',
        )
        .mockImplementation(function (
            this: HTMLAnchorElement,
        ) {
            filenames.push(this.download);
        });

    vi.spyOn(
        URL,
        'revokeObjectURL',
    ).mockImplementation(() => undefined);

    return {
        blobs,
        filenames,
        createObjectURL,
        click,
    };
}

/**
 * Reads the exact content passed to the
 * browser download API.
 */
async function readDownload(
    downloads: ReturnType<
        typeof mockBrowserDownloads
    >,
    index = 0,
): Promise<string> {
    const blob = downloads.blobs[index];

    if (!blob) {
        throw new Error(
            'Expected download Blob was not created.',
        );
    }

    return blob.text();
}

/**
 * Renders the real Workspace and runs
 * the production compilation pipeline.
 */
async function compileWorkspace(
    redactSecrets = true,
) {
    render(<WorkspaceApp />);
  await waitFor(() => { expect(screen.getByRole('button', { name: 'Compile Context' })).not.toBeDisabled(); });

    fireEvent.change(
        screen.getByLabelText(
            'Source Transcript / JSON',
        ),
        {
            target: {
                value: TEST_TRANSCRIPT,
            },
        },
    );

    if (!redactSecrets) {
        fireEvent.click(
            screen.getByRole('checkbox', {
                name: 'Redact secrets',
            }),
        );
    }

    fireEvent.click(
        screen.getByRole('button', {
            name: 'Compile Context',
        }),
    );

    await screen.findByRole('button', {
        name: 'Export Raw .json',
    });

    await waitFor(() => {
        expect(
            screen.getByRole('button', {
                name: 'Export Raw .json',
            }),
        ).not.toBeDisabled();
    });
}

/**
 * Checks metadata against the exact
 * exported JSON rather than the source CIR.
 */
async function verifyExportMetadata(
    kind: 'raw' | 'redacted',
    json: string,
    expectedRedactionCount: number,
) {
    const panel = await screen.findByRole(
        'region',
        {
            name: `${kind} JSON export metadata`,
        },
    );

    const expectedHash =
        await computeContentHash(json);

    expect(
        within(panel).getByText(expectedHash),
    ).toBeInTheDocument();

    expect(expectedHash).toMatch(
        /^[a-f0-9]{64}$/,
    );

    expect(
        within(panel)
            .getByText('Characters')
            .nextElementSibling,
    ).toHaveTextContent(
        String(json.length),
    );

    expect(
        within(panel)
            .getByText('Redactions')
            .nextElementSibling,
    ).toHaveTextContent(
        new RegExp(
            `^${String(expectedRedactionCount)}$`,
        ),
    );

    expect(
        within(panel)
            .getByText('Privacy applied')
            .nextElementSibling,
    ).toHaveTextContent(
        kind === 'redacted'
            ? 'Yes'
            : 'No',
    );

    expect(
        within(panel).getByText(
            'Download initiated',
        ),
    ).toBeInTheDocument();

    return expectedHash;
}

describe('ContextOS Workspace Export Safety', () => {
    describe('Raw JSON Export Confirmation', () => {
        it('requires confirmation and prevents downloads when cancelled', async () => {
            const downloads =
                mockBrowserDownloads();

            const confirm = mockConfirm(false);

            await compileWorkspace();

            fireEvent.click(
                screen.getByRole('button', {
                    name: 'Export Raw .json',
                }),
            );

            expect(confirm).toHaveBeenCalledTimes(1);

            expect(confirm).toHaveBeenCalledWith(
                expect.stringContaining(
                    'Unredacted export',
                ),
            );

            expect(confirm).toHaveBeenCalledWith(
                expect.stringContaining(
                    'Prompt privacy settings do not apply',
                ),
            );

            expect(
                downloads.createObjectURL,
            ).not.toHaveBeenCalled();

            expect(
                downloads.click,
            ).not.toHaveBeenCalled();

            expect(
                screen.queryByRole('region', {
                    name: 'raw JSON export metadata',
                }),
            ).not.toBeInTheDocument();

            expect(
                screen.getByRole('button', {
                    name: 'Export Raw .json',
                }),
            ).not.toBeDisabled();
        });

        it('downloads original JSON only after explicit confirmation', async () => {
            const downloads =
                mockBrowserDownloads();

            const confirm = mockConfirm(true);

            await compileWorkspace();

            fireEvent.click(
                screen.getByRole('button', {
                    name: 'Export Raw .json',
                }),
            );

            await screen.findByRole('region', {
                name: 'raw JSON export metadata',
            });

            expect(confirm).toHaveBeenCalledTimes(1);

            expect(
                downloads.createObjectURL,
            ).toHaveBeenCalledTimes(1);

            expect(downloads.click)
                .toHaveBeenCalledTimes(1);

            expect(downloads.filenames).toEqual([
                'contextos-cir-raw.json',
            ]);

            const json =
                await readDownload(downloads);

            const parsed: unknown =
                JSON.parse(json);

            expect(parsed).toMatchObject({
                schemaVersion: 1,

                rawSource: TEST_TRANSCRIPT,

                captureMetadata: {
                    capturedMessageCount: 5,
                    completenessVerified: false,
                },
            });

            expect(json).toContain(
                SYNTHETIC_PASSWORD,
            );

            await verifyExportMetadata(
                'raw',
                json,
                0,
            );
        });
    });

    describe('Redacted JSON Export', () => {
        it('redacts exported JSON independently of prompt privacy settings', async () => {
            const downloads =
                mockBrowserDownloads();

            const confirm = mockConfirm(true);

            // Disable prompt redaction.
            // Redacted JSON must still be protected.
            await compileWorkspace(false);

            fireEvent.click(
                screen.getByRole('button', {
                    name: 'Export Redacted .json',
                }),
            );

            await screen.findByRole('region', {
                name: 'redacted JSON export metadata',
            });

            expect(confirm)
                .not.toHaveBeenCalled();

            expect(downloads.filenames).toEqual([
                'contextos-cir-redacted.json',
            ]);

            const json =
                await readDownload(downloads);

            const parsed: unknown =
                JSON.parse(json);

            expect(parsed).toMatchObject({
                schemaVersion: 1,

                rawSource: TEST_TRANSCRIPT.replace(
                    SYNTHETIC_PASSWORD,
                    '[REDACTED_PASSWORD]',
                ),

                captureMetadata: {
                    capturedMessageCount: 5,
                },
            });

            expect(json).not.toContain(
                SYNTHETIC_PASSWORD,
            );

            expect(json).toContain(
                '[REDACTED_PASSWORD]',
            );

            await verifyExportMetadata(
                'redacted',
                json,
                3,
            );

            // The original input remains unchanged.
            expect(
                screen.getByLabelText(
                    'Source Transcript / JSON',
                ),
            ).toHaveValue(TEST_TRANSCRIPT);
        });

        it('produces distinct and accurate raw and redacted export hashes', async () => {
            const downloads =
                mockBrowserDownloads();

            mockConfirm(true);

            await compileWorkspace();

            fireEvent.click(
                screen.getByRole('button', {
                    name: 'Export Redacted .json',
                }),
            );

            await screen.findByRole('region', {
                name: 'redacted JSON export metadata',
            });

            const redactedJson =
                await readDownload(downloads, 0);

            const redactedHash =
                await verifyExportMetadata(
                    'redacted',
                    redactedJson,
                    3,
                );

            fireEvent.click(
                screen.getByRole('button', {
                    name: 'Export Raw .json',
                }),
            );

            await screen.findByRole('region', {
                name: 'raw JSON export metadata',
            });

            const rawJson =
                await readDownload(downloads, 1);

            const rawHash =
                await verifyExportMetadata(
                    'raw',
                    rawJson,
                    0,
                );

            expect(downloads.filenames).toEqual([
                'contextos-cir-redacted.json',
                'contextos-cir-raw.json',
            ]);

            expect(rawHash).not.toBe(
                redactedHash,
            );

            expect(rawJson).toContain(
                SYNTHETIC_PASSWORD,
            );

            expect(redactedJson).not.toContain(
                SYNTHETIC_PASSWORD,
            );

            // Verify that this fixture changes
            // only the original password values.
            expect(redactedJson).toBe(
                rawJson.replaceAll(
                    SYNTHETIC_PASSWORD,
                    '[REDACTED_PASSWORD]',
                ),
            );

            const occurrences =
                redactedJson.match(
                    /\[REDACTED_PASSWORD\]/g,
                ) ?? [];

            expect(occurrences)
                .toHaveLength(3);
        });
    });

    describe('Stale Output Invalidation', () => {
        it.each([
            'source',
            'next-request',
            'mode',
            'redaction',
            'behavior',
        ] as const)(
            'removes previous output after changing %s',
            async (changedField) => {
                mockBrowserDownloads();

                await compileWorkspace();

                // Generate export metadata before
                // changing compilation inputs.
                fireEvent.click(
                    screen.getByRole('button', {
                        name: 'Export Redacted .json',
                    }),
                );

                await screen.findByRole(
                    'region',
                    {
                        name: 'redacted JSON export metadata',
                    },
                );

                switch (changedField) {
                    case 'source':
                        fireEvent.change(
                            screen.getByLabelText(
                                'Source Transcript / JSON',
                            ),
                            {
                                target: {
                                    value:
                                        'User: Start a new project.',
                                },
                            },
                        );
                        break;

                    case 'next-request':
                        fireEvent.change(
                            screen.getByLabelText(
                                'Optional Next User Request',
                            ),
                            {
                                target: {
                                    value:
                                        'Implement authentication.',
                                },
                            },
                        );
                        break;

                    case 'mode':
                        fireEvent.change(
                            screen.getByLabelText(
                                'Compilation mode',
                            ),
                            {
                                target: {
                                    value:
                                        'focused-continuity',
                                },
                            },
                        );
                        break;

                    case 'redaction':
                        fireEvent.click(
                            screen.getByRole(
                                'checkbox',
                                {
                                    name: 'Redact secrets',
                                },
                            ),
                        );
                        break;

                    case 'behavior':
                        fireEvent.click(
                            screen.getByRole(
                                'checkbox',
                                {
                                    name: 'Exclude behavior',
                                },
                            ),
                        );
                        break;
                }

                expect(
                    screen.queryByRole('button', {
                        name: 'Export Raw .json',
                    }),
                ).not.toBeInTheDocument();

                expect(
                    screen.queryByRole('button', {
                        name: 'Export Redacted .json',
                    }),
                ).not.toBeInTheDocument();

                expect(
                    screen.queryByRole('button', {
                        name: 'Export .md',
                    }),
                ).not.toBeInTheDocument();

                expect(
                    screen.queryByRole('button', {
                        name: 'Export .txt',
                    }),
                ).not.toBeInTheDocument();

                expect(
                    screen.queryByRole('region', {
                        name: 'redacted JSON export metadata',
                    }),
                ).not.toBeInTheDocument();

                expect(
                    screen.getByText(
                        'Paste a conversation and click Compile Context to inspect all ContextOS engines.',
                    ),
                ).toBeInTheDocument();
            },
        );
    });

    describe('Markdown and Text Export Privacy', () => {
        it.each([
            'md',
            'txt',
        ] as const)(
            'requires confirmation before exporting unredacted .%s prompts',
            async (format) => {
                const downloads =
                    mockBrowserDownloads();

                const confirm = mockConfirm(false);

                await compileWorkspace(false);

                const exportButton =
                    screen.getByRole('button', {
                        name: `Export .${format}`,
                    });

                fireEvent.click(exportButton);

                expect(confirm)
                    .toHaveBeenCalledTimes(1);

                expect(confirm)
                    .toHaveBeenCalledWith(
                        expect.stringContaining(
                            'Unredacted prompt export',
                        ),
                    );

                expect(downloads.click)
                    .not.toHaveBeenCalled();

                expect(
                    downloads.createObjectURL,
                ).not.toHaveBeenCalled();

                // Explicitly approve the next export.
                confirm.mockReturnValue(true);

                fireEvent.click(exportButton);

                expect(confirm)
                    .toHaveBeenCalledTimes(2);

                expect(downloads.filenames)
                    .toEqual([
                        `contextos-prompt.${format}`,
                    ]);

                const prompt =
                    await readDownload(downloads);

                expect(prompt).toContain(
                    SYNTHETIC_PASSWORD,
                );

                expect(prompt).toContain(
                    'Original Conversation Transcript',
                );
            },
        );

        it.each([
            'md',
            'txt',
        ] as const)(
            'exports privacy-filtered .%s prompts without raw export confirmation',
            async (format) => {
                const downloads =
                    mockBrowserDownloads();

                const confirm = mockConfirm(true);

                await compileWorkspace();

                fireEvent.click(
                    screen.getByRole('button', {
                        name: `Export .${format}`,
                    }),
                );

                expect(confirm)
                    .not.toHaveBeenCalled();

                expect(downloads.filenames)
                    .toEqual([
                        `contextos-prompt.${format}`,
                    ]);

                const prompt =
                    await readDownload(downloads);

                expect(prompt).not.toContain(
                    SYNTHETIC_PASSWORD,
                );

                expect(prompt).toContain(
                    '[REDACTED_PASSWORD]',
                );
            },
        );
    });

    describe('Safe Export Error Handling', () => {
        it('handles JSON download errors without publishing false export metadata', async () => {
            const downloads =
                mockBrowserDownloads();

            downloads.createObjectURL
                .mockImplementationOnce(() => {
                    throw new Error(
                        `Synthetic private detail: ${SYNTHETIC_PASSWORD}`,
                    );
                });

            await compileWorkspace();

            fireEvent.click(
                screen.getByRole('button', {
                    name: 'Export Redacted .json',
                }),
            );

            const alert =
                await screen.findByRole('alert');

            expect(alert).toHaveTextContent(
                'JSON export failed.',
            );

            expect(alert).not.toHaveTextContent(
                SYNTHETIC_PASSWORD,
            );

            expect(
                screen.queryByRole('region', {
                    name: 'redacted JSON export metadata',
                }),
            ).not.toBeInTheDocument();

            expect(downloads.click)
                .not.toHaveBeenCalled();

            expect(
                screen.getByRole('button', {
                    name: 'Export Redacted .json',
                }),
            ).not.toBeDisabled();
        });

        it('handles prompt download failures without exposing private exception details', async () => {
            const downloads =
                mockBrowserDownloads();

            downloads.createObjectURL
                .mockImplementationOnce(() => {
                    throw new Error(
                        `Synthetic private detail: ${SYNTHETIC_PASSWORD}`,
                    );
                });

            await compileWorkspace();

            fireEvent.click(
                screen.getByRole('button', {
                    name: 'Export .md',
                }),
            );

            expect(
                screen.getByRole('alert'),
            ).toHaveTextContent(
                'Prompt export failed.',
            );

            expect(
                screen.getByRole('alert'),
            ).not.toHaveTextContent(
                SYNTHETIC_PASSWORD,
            );

            expect(downloads.click)
                .not.toHaveBeenCalled();

            expect(
                screen.getByRole('button', {
                    name: 'Export .md',
                }),
            ).not.toBeDisabled();
        });
    });
});

it('copies the exact finalized Workspace prompt rather than filtered preview lines', async () => {
    const previous = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    try {
        const downloads = mockBrowserDownloads();
        await compileWorkspace();
        fireEvent.change(screen.getByLabelText('Filter prompt lines'), { target: { value: 'impossible-filter' } });
        fireEvent.click(screen.getByRole('button', { name: 'Copy compiled context' }));
        await screen.findByText('Context copied. Paste into a fresh destination chat when ready.');
        fireEvent.click(screen.getByRole('button', { name: 'Export .md' }));
        expect(writeText).toHaveBeenCalledTimes(1);
        expect(writeText).toHaveBeenCalledWith(await readDownload(downloads));
        expect(writeText.mock.calls[0]?.[0]).not.toContain(SYNTHETIC_PASSWORD);
    } finally {
        if (previous) Object.defineProperty(navigator, 'clipboard', previous);
        else Reflect.deleteProperty(navigator, 'clipboard');
    }
});

it('does not copy an unredacted Workspace prompt when confirmation is cancelled', async () => {
    const previous = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    try {
        const confirm = mockConfirm(false);
        await compileWorkspace(false);
        fireEvent.click(screen.getByRole('button', { name: 'Copy compiled context' }));
        expect(confirm).toHaveBeenCalledTimes(1);
        expect(writeText).not.toHaveBeenCalled();
    } finally {
        if (previous) Object.defineProperty(navigator, 'clipboard', previous);
        else Reflect.deleteProperty(navigator, 'clipboard');
    }
});
