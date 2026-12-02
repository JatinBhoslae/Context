import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { runContextOSPipeline } from '../../core/compiler/pipelineOrchestrator';
import { redactSensitiveText, exportRedactedCIRJson } from '../../core/privacy/privacyEngine';
import { createSession, deleteSession } from '../../core/storage/sessionStore';
import { generateTransferPackage, importConversationIntoSession } from '../../core/session-state/sessionTeleportation';
import { computeContentHash } from '../../core/integrity/contentHash';
import { countLocalTokens } from '../../core/tokenization/tokenManager';

type Turn = { role: 'user' | 'assistant'; content: string };
const code = [
  'const pool = new Pool({ connectionString: process.env.DATABASE_URL, });',
  'function hashToken(token: string): string {',
  '  return crypto.createHash("sha256").update(token).digest("hex");',
  '}',
  'export async function verifySession(req: Request) {',
  '  const sessionToken = req.cookies?.session_id;',
  '  const tokenHash = hashToken(sessionToken);',
  '  const result = await pool.query("SELECT user_id FROM sessions");',
  '  return result;',
  '}',
  'const validate = (value: string) => value.length > 0;',
].join('\n');
const original: Turn[] = [
  { role: 'user', content: 'We will use React and PostgreSQL.' },
  { role: 'assistant', content: 'Confirmed.' },
  { role: 'user', content: 'Here is our plan:\n1. Setup database\n2. Build authentication\n3. Deploy to production\nPlease always use concise answers. Never change unrelated code.' },
  { role: 'assistant', content: 'Use src/auth.ts:\n```ts\nexport function verifySession() { return true; }\n```\nThis is a placeholder only, not production authentication.' },
  { role: 'user', content: 'I completed step 1. Skip deployment for now.' },
  { role: 'user', content: 'Switch to Vue instead of React because the project uses Vue. The previous authentication fix did not work.' },
  { role: 'assistant', content: 'Next, build authentication in src/auth.ts.' },
];
const continuation: Turn[] = [
  { role: 'assistant', content: 'Ready to continue.' },
  { role: 'user', content: 'next' },
  { role: 'assistant', content: 'Possible alternatives: Fastify, JWT, Lucia/Auth.js, Prisma or Drizzle. Which stack should we use?' },
  { role: 'user', content: 'We will use Node.js with Express, HTTP-only session cookies, and the pg database client.\nDo not use JWT or Prisma.\nFirst implement secure session verification in src/auth.ts. We will implement login and logout later.' },
  { role: 'assistant', content: 'Illustrative code, not a complete authentication implementation:\n```ts\n' + code + '\n```' },
  { role: 'user', content: 'Session verification is now completed and tested successfully. Mark it as completed. We will implement the login endpoint next. Logout and deployment are postponed.' },
  { role: 'assistant', content: 'Ready to implement the login endpoint. Which password hashing library should we use?' },
];
const analyze = (turns: Turn[], conversationId = 'intel-synthetic') => runContextOSPipeline({
  rawContent: JSON.stringify({ conversationId, messages: turns.map((turn, index) => ({ id: `turn-${String(index)}`, ...turn })) }),
}, { redactSecrets: true, includeEvidenceMarkers: true });
const merged = () => analyze([...original, ...continuation]);
const section = (text: string, id: string) => text.split(`## [${id}]`)[1]?.split(/\n## \[[A-N]\]/)[0] ?? '';

describe('Context intelligence corrective regressions', () => {
  it('preserves environment references, primitive parameter annotations and cookie reads', () => {
    expect(redactSensitiveText(code).redactedText).toBe(code);
    expect(redactSensitiveText(code).findings).toEqual([]);
  });
  it('still redacts literal secrets, including values that resemble references', () => {
    const input = ['password=example123', 'token=string', 'const token = "example789";', 'connectionString: "postgres://user:example123@localhost/db"', 'token="process.env.SECRET"'].join('\n');
    const result = redactSensitiveText(input);
    expect(result.findings).toHaveLength(5);
    expect(result.redactedText).not.toContain('example123');
    expect(result.redactedText).not.toContain('example789');
    expect(result.redactedText).not.toContain('process.env.SECRET');
  });
  it('retains structured secret-field redaction and does not mutate input', () => {
    const source = { token: 'string', password: 'example123', content: code };
    const result = exportRedactedCIRJson(source);
    expect(result.json).toContain('[REDACTED_TOKEN]');
    expect(result.json).not.toContain('example123');
    expect(source.token).toBe('string');
    expect(source.content).toBe(code);
  });
  it('extracts typed user-confirmed decisions from a compound technology statement', async () => {
    const result = await merged();
    for (const [subject, option] of [['runtime', 'Node.js'], ['backend-framework', 'Express'], ['database-client', 'pg'], ['authentication-mechanism', 'HTTP-only session cookies'], ['frontend-framework', 'Vue'], ['database', 'PostgreSQL']]) {
      expect(result.dna.decisionLedger).toEqual(expect.arrayContaining([expect.objectContaining({ subject, selectedOption: option, status: 'confirmed' })]));
    }
  });
  it('records explicit rejected options without confirming assistant alternatives', async () => {
    const result = await merged();
    for (const option of ['JWT', 'Prisma']) expect(result.dna.decisionLedger).toEqual(expect.arrayContaining([expect.objectContaining({ proposedOption: option, status: 'rejected' })]));
    expect(result.dna.decisionLedger.some((entry) => entry.status === 'confirmed' && /Fastify|Drizzle|JWT|Prisma/.test(entry.proposedOption))).toBe(false);
  });
  it('does not label an affirmative replacement as a rejected approach', async () => {
    const result = await merged();
    expect(result.behavior.negativeMemory.records).toEqual(expect.arrayContaining([expect.objectContaining({ originalApproach: 'React', replacementApproach: 'Vue', status: 'superseded' })]));
    expect(result.behavior.negativeMemory.records.some((record) => record.status === 'rejected' && /Switch to Vue/i.test(record.originalApproach))).toBe(false);
    expect(result.dna.contextDna.rejectedApproaches.some((record) => /Switch to Vue/i.test(record.approach))).toBe(false);
  });
  it('updates the named continuation without marking the whole parent task complete', async () => {
    const result = await merged();
    const state = result.sessionState.state;
    expect(state.activeTask?.title).toBe('login endpoint');
    expect(result.sessionState.checkpoint.suggestedContinuationPoint).toBe('login endpoint');
    expect(state.completedTasks.some((task) => /session verification/i.test(task.title))).toBe(true);
    expect(state.completedTasks.some((task) => /setup database/i.test(task.title))).toBe(true);
    expect(state.completedTasks.some((task) => /build authentication/i.test(task.title))).toBe(false);
    expect(state.deferredTasks.some((task) => /logout/i.test(task.title))).toBe(true);
    expect(state.deferredTasks.some((task) => /deploy/i.test(task.title))).toBe(true);
  });
  it('supersedes login postponement while retaining logout postponement and failure evidence', async () => {
    const result = await merged();
    const records = result.behavior.negativeMemory.records;
    expect(records).toEqual(expect.arrayContaining([expect.objectContaining({ originalApproach: 'login', status: 'superseded' }), expect.objectContaining({ originalApproach: 'logout', status: 'postponed' })]));
    expect(records.some((record) => record.status === 'postponed' && /login/i.test(record.originalApproach))).toBe(false);
    expect(records.some((record) => record.status === 'failed')).toBe(true);
    expect(result.dna.contextDna.tasks.some((task) => /did not work/i.test(task.title))).toBe(false);
  });
  it('keeps confirmed, rejected, historical and mentioned technologies distinguishable', async () => {
    const result = await merged();
    const technical = section(result.finalPrompt, 'I');
    expect(technical).toContain('Current frontend-framework: Vue');
    expect(technical).toContain('Current database-client: pg');
    expect(technical).toContain('Historical technology [SUPERSEDED]: React');
    expect(technical).toContain('Historical technology [REJECTED]: Prisma');
    expect(technical).toContain('Framework mentions (not confirmed choices): Fastify');
  });
  it('does not index plain variable assignments as function definitions or the known library alias as a file', async () => {
    const result = await merged();
    expect(result.dna.technicalIndex.functionNames).toEqual(expect.arrayContaining(['verifySession', 'hashToken', 'validate']));
    for (const variable of ['pool', 'sessionToken', 'tokenHash', 'result']) expect(result.dna.technicalIndex.functionNames).not.toContain(variable);
    expect(result.dna.technicalIndex.filePaths).toContain('src/auth.ts');
    expect(result.dna.technicalIndex.filePaths).not.toContain('Lucia/Auth.js');
  });
  it('omits unconfirmed code-heavy style examples without altering the source transcript', async () => {
    const result = await merged();
    expect(section(result.finalPrompt, 'E')).not.toContain('hashToken');
    expect(section(result.finalPrompt, 'L')).toContain(code);
    expect(result.cir.messages).toHaveLength(14);
  });
  it('does not manufacture tasks from negated completion or unrelated generic deferral', async () => {
    const result = await analyze([{ role: 'user', content: 'Here is our plan:\n1. Setup database\n2. Build API' }, { role: 'user', content: 'Build API is not completed. Skip analytics for now.' }]);
    expect(result.sessionState.state.completedTasks).toHaveLength(0);
    expect(result.sessionState.state.deferredTasks).toHaveLength(0);
    expect(result.sessionState.state.pendingTasks).toHaveLength(2);
  });
  it('warns about an unresolved confirmed/rejected contradiction instead of silently selecting a winner', async () => {
    const result = await analyze([{ role: 'user', content: 'We will use JWT. Do not use JWT. We will use JWT.' }]);
    expect(result.compiled.warnings.some((warning) => warning.includes('Conflicting confirmed and rejected decision'))).toBe(true);
    expect(section(result.finalPrompt, 'C')).toContain('Review required:');
  });
  it('does not resolve a named next-task declaration as an earlier vague reference', async () => {
    const result = await merged();
    const latestUser = result.cir.messages.filter((message) => message.role === 'user').at(-1);
    expect(result.sessionState.referenceIndex.entries.some((entry) => entry.sourceMessageId === latestUser?.id && entry.phrase.toLowerCase() === 'next')).toBe(false);
  });
  it('reconstructs the updated checkpoint through the saved-session path and validates the final prompt hash', async () => {
    const created = await createSession('Synthetic context intelligence regression');
    try {
      const first = await analyze(original, 'intel-original');
      const second = await analyze(continuation, 'intel-continuation');
      await importConversationIntoSession(created.sessionId, first.cir);
      const session = await importConversationIntoSession(created.sessionId, second.cir);
      expect(session.messages).toHaveLength(14);
      const transfer = await generateTransferPackage(session, 'full-session', undefined, { redactSecrets: true });
      expect(transfer.prompt).toContain('Continuation Point: login endpoint');
      expect(transfer.prompt).toContain('connectionString: process.env.DATABASE_URL');
      expect(transfer.prompt).toContain('function hashToken(token: string)');
      expect(transfer.prompt).toContain('const sessionToken = req.cookies?.session_id;');
      expect(transfer.compilation?.contentIntegrityHash).toBe(await computeContentHash(transfer.prompt));
      expect(transfer.compilation?.tokenEstimate).toBe(countLocalTokens(transfer.prompt));
    } finally { await deleteSession(created.sessionId); }
  });
});
