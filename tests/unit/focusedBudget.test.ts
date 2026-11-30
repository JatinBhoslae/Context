
import { describe, expect, it } from 'vitest';

import {
    runContextOSPipeline,
} from '../../core/compiler/pipelineOrchestrator';

import {
    computeContentHash,
} from '../../core/integrity/contentHash';

import {
    countLocalTokens,
} from '../../core/tokenization/tokenManager';

describe('Focused Continuity & Prompt Budget Enforcement', () => {
    const longTranscript = [
        'User: We will use React.',
        'Assistant: React is selected.',

        ...Array.from({ length: 10 }, (_, index) => [
            `User: Historical discussion ${String(index + 1)}.`,
            `Assistant: ${'orchard meadow lantern pebble '.repeat(200)}`,
        ]).flat(),

        'User: Continue with React authentication.',
        'Assistant: The next step is authentication.',
    ].join('\n');

    it('keeps important decisions and recent messages within the prompt budget', async () => {
        const result = await runContextOSPipeline(
            { rawContent: longTranscript },
            {
                mode: 'focused-continuity',
                destinationLimitTokens: 2500,
                reservedOutputTokens: 400,
                overheadAllowanceTokens: 100,
            },
        );

        const messages = result.cir.messages;
        const firstMessage = messages[0];
        const lastMessage = messages[messages.length - 1];

        const latestUserMessage = [...messages]
            .reverse()
            .find((message) => message.role === 'user');

        if (!firstMessage || !lastMessage || !latestUserMessage) {
            throw new Error('Expected captured messages are missing.');
        }

        expect(result.compiled.includedMessageIds).toContain(
            firstMessage.id,
        );

        expect(result.compiled.includedMessageIds).toContain(
            latestUserMessage.id,
        );

        expect(result.compiled.includedMessageIds).toContain(
            lastMessage.id,
        );

        expect(result.compiled.mandatoryMessageIds).toContain(
            latestUserMessage.id,
        );

        expect(
            result.compiled.omittedMessageIds.length,
        ).toBeGreaterThan(0);

        expect(
            result.tokenReport.availablePromptBudgetTokens,
        ).toBe(2000);

        expect(
            countLocalTokens(result.finalPrompt),
        ).toBeLessThanOrEqual(2000);

        expect(result.compiled.oversized).toBe(false);
        expect(result.tokenReport.oversized).toBe(false);
    });

    it('preserves chronological order after relevance-based selection', async () => {
        const result = await runContextOSPipeline(
            { rawContent: longTranscript },
            {
                mode: 'focused-continuity',
                destinationLimitTokens: 2500,
                reservedOutputTokens: 500,
            },
        );

        const selectedIds = new Set(
            result.compiled.includedMessageIds,
        );

        const expectedOrder = result.cir.messages
            .filter((message) => selectedIds.has(message.id))
            .map((message) => message.id);

        expect(result.compiled.includedMessageIds).toEqual(
            expectedOrder,
        );
    });

    it('accurately reports included and omitted messages', async () => {
        const result = await runContextOSPipeline(
            { rawContent: longTranscript },
            {
                mode: 'focused-continuity',
                destinationLimitTokens: 2500,
                reservedOutputTokens: 500,
            },
        );

        const included = result.compiled.includedMessageIds;
        const omitted = result.compiled.omittedMessageIds;

        const originalIds = result.cir.messages.map(
            (message) => message.id,
        );

        const combinedIds = [...included, ...omitted];

        expect(combinedIds).toHaveLength(originalIds.length);

        expect(new Set(combinedIds)).toEqual(
            new Set(originalIds),
        );

        expect(
            included.some((id) => omitted.includes(id)),
        ).toBe(false);
    });

    it('accurately reports included and omitted CRP sections', async () => {
        const result = await runContextOSPipeline(
            { rawContent: longTranscript },
            {
                mode: 'focused-continuity',
                destinationLimitTokens: 2000,
                reservedOutputTokens: 400,
            },
        );

        const included = result.compiled.includedSections;
        const omitted = result.compiled.omittedSections ?? [];

        expect(new Set([...included, ...omitted])).toEqual(
            new Set([
                'A', 'B', 'C', 'D', 'E', 'F', 'G',
                'H', 'I', 'J', 'K', 'L', 'M', 'N',
            ]),
        );

        expect(
            included.some((section) => omitted.includes(section)),
        ).toBe(false);

        expect(included).toContain('A');
        expect(included).toContain('L');
        expect(included).toContain('M');
        expect(included).toContain('N');
    });

    it('preserves all context when the complete prompt fits', async () => {
        const result = await runContextOSPipeline(
            {
                rawContent: [
                    'User: We will use React.',
                    'Assistant: React is selected.',
                    'User: Continue with authentication.',
                ].join('\n'),
            },
            {
                mode: 'focused-continuity',
                destinationLimitTokens: 16000,
                reservedOutputTokens: 1000,
            },
        );

        expect(result.compiled.omittedMessageIds).toEqual([]);
        expect(result.compiled.omittedSections).toEqual([]);

        expect(result.compiled.includedMessageIds).toHaveLength(
            result.cir.messages.length,
        );

        expect(
            result.compiled.includedSections,
        ).toHaveLength(14);

        expect(result.compiled.oversized).toBe(false);
    });

    it('preserves mandatory context and reports an impossible focused budget', async () => {
        const latestRequest = 'authentication '.repeat(1500);

        const result = await runContextOSPipeline(
            {
                rawContent: `User: ${latestRequest}`,
            },
            {
                mode: 'focused-continuity',
                destinationLimitTokens: 200,
                reservedOutputTokens: 50,
            },
        );

        const latestMessage = result.cir.messages[0];

        if (!latestMessage) {
            throw new Error('Expected mandatory message is missing.');
        }

        expect(result.compiled.includedMessageIds).toContain(
            latestMessage.id,
        );

        expect(result.compiled.mandatoryMessageIds).toContain(
            latestMessage.id,
        );

        expect(result.compiled.oversized).toBe(true);
        expect(result.tokenReport.oversized).toBe(true);

        expect(result.compiled.warnings).toContain(
            'Mandatory context exceeds the configured budget.',
        );
    });

    it('does not silently truncate Full Continuity Mode', async () => {
        const result = await runContextOSPipeline(
            { rawContent: longTranscript },
            {
                mode: 'full-continuity',
                destinationLimitTokens: 1000,
                reservedOutputTokens: 200,
            },
        );

        expect(result.compiled.includedMessageIds).toHaveLength(
            result.cir.messages.length,
        );

        expect(result.compiled.omittedMessageIds).toEqual([]);

        expect(result.compiled.oversized).toBe(true);

        expect(result.compiled.warnings).toContain(
            'Complete context exceeds the configured budget.',
        );
    });

    it('does not silently truncate Raw Mode', async () => {
        const result = await runContextOSPipeline(
            { rawContent: longTranscript },
            {
                mode: 'raw',
                destinationLimitTokens: 1000,
                reservedOutputTokens: 200,
            },
        );

        expect(result.compiled.includedSections).toEqual([
            'A', 'B', 'L', 'N',
        ]);

        expect(result.compiled.includedMessageIds).toHaveLength(
            result.cir.messages.length,
        );

        expect(result.compiled.omittedMessageIds).toEqual([]);
        expect(result.compiled.oversized).toBe(true);
    });

    it('excludes behavioral sections when privacy settings require it', async () => {
        const result = await runContextOSPipeline(
            {
                rawContent: [
                    'User: Keep responses concise.',
                    'Assistant: Understood.',
                    'User: Continue with React.',
                ].join('\n'),
            },
            {
                mode: 'focused-continuity',
                excludeBehavioralContext: true,
            },
        );

        expect(
            result.compiled.includedSections,
        ).not.toContain('D');

        expect(
            result.compiled.includedSections,
        ).not.toContain('E');

        expect(
            result.compiled.omittedSections,
        ).toContain('D');

        expect(
            result.compiled.omittedSections,
        ).toContain('E');
    });

    it('measures and hashes the final redacted prompt', async () => {
        const secret = 'sk-1234567890abcdef123456';

        const result = await runContextOSPipeline(
            {
                rawContent: [
                    `User: The example API key is ${secret}.`,
                    'Assistant: Keep credentials private.',
                ].join('\n'),
            },
            {
                mode: 'focused-continuity',
                redactSecrets: true,
                destinationLimitTokens: 8000,
                reservedOutputTokens: 1000,
            },
        );

        expect(result.finalPrompt).not.toContain(secret);
        expect(result.finalPrompt).toContain('[REDACTED_API_KEY]');

        expect(result.redaction).not.toBeNull();

        expect(
            result.redaction?.findings.length ?? 0,
        ).toBeGreaterThan(0);

        expect(result.compiled.prompt).toBe(result.finalPrompt);

        expect(result.compiled.characterCount).toBe(
            result.finalPrompt.length,
        );

        expect(result.compiled.estimatedTokenCount).toBe(
            countLocalTokens(result.finalPrompt),
        );

        expect(result.tokenReport.estimatedTokenCount).toBe(
            countLocalTokens(result.finalPrompt),
        );

        expect(result.compiled.contentIntegrityHash).toBe(
            await computeContentHash(result.finalPrompt),
        );
    });

    it('produces identical focused output for the same input and options', async () => {
        const input = { rawContent: longTranscript };

        const options = {
            mode: 'focused-continuity' as const,
            destinationLimitTokens: 2500,
            reservedOutputTokens: 500,
        };

        const first = await runContextOSPipeline(input, options);
        const second = await runContextOSPipeline(input, options);

        expect(first.finalPrompt).toBe(second.finalPrompt);

        expect(first.compiled.contentIntegrityHash).toBe(
            second.compiled.contentIntegrityHash,
        );

        expect(first.compiled.includedMessageIds).toEqual(
            second.compiled.includedMessageIds,
        );

        expect(first.compiled.omittedMessageIds).toEqual(
            second.compiled.omittedMessageIds,
        );
    });

    it('rejects invalid destination budgets', async () => {
        await expect(
            runContextOSPipeline(
                { rawContent: 'User: Hello.' },
                {
                    destinationLimitTokens: 100,
                    reservedOutputTokens: 100,
                },
            ),
        ).rejects.toThrow('Impossible token budget');
    });
});
