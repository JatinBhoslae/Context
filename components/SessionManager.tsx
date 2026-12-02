import { useEffect, useRef, useState, type ReactElement } from 'react';
import type { Conversation } from '../types/cir';
import type { ResolvedExtensionSettings } from '../types/extension';
import type { LogicalSession, TransferMode, TransferResult } from '../types/session';
import { createSession, deleteSession, exportSessionPackage, getSession, importSessionPackage, listSessions, parseSessionPackage, rememberCopiedTransfer, renameSession, resetSession } from '../core/storage/sessionStore';
import { generateTransferPackage, importConversationIntoSession } from '../core/session-state/sessionTeleportation';
import { exportRedactedCIRJson, PRIVACY_DETECTION_DISCLAIMER } from '../core/privacy/privacyEngine';
import { buildTransferOptions } from '../utils/compilationSettings';
import { readSessionAtVersion } from '../core/session-state/sessionSnapshots';
import type { preparePortableTransfer } from '../core/protocol/crp2';
import { downloadLocalText } from '../utils/localDownload';

const BUTTON = 'rounded border border-zinc-700 px-3 py-1.5 text-xs disabled:opacity-50';
const FIELD = 'rounded border border-zinc-700 bg-zinc-900 p-2 text-xs';

export default function SessionManager({ settings, conversation, disabled, nextRequest }: {
  settings: ResolvedExtensionSettings; conversation: Conversation | null; disabled: boolean; nextRequest: string;
}): ReactElement {
  const [sessions, setSessions] = useState<LogicalSession[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [title, setTitle] = useState('');
  const [mode, setMode] = useState<TransferMode>('full-session');
  const [baseVersion, setBaseVersion] = useState('');
  const [logicalBranch, setLogicalBranch] = useState('main');
  const [suppressKnownTransfers, setSuppressKnownTransfers] = useState(false);
  const [portableBase, setPortableBase] = useState('');
  const [portableFingerprint, setPortableFingerprint] = useState('');
  const [portableVersion, setPortableVersion] = useState('');
  const [portable, setPortable] = useState<Awaited<ReturnType<typeof preparePortableTransfer>> | null>(null);
  const [portableScope, setPortableScope] = useState('');
  const [transfer, setTransfer] = useState<TransferResult | null>(null);
  const [transferRequest, setTransferRequest] = useState('');
  const [transferSessionSnapshot, setTransferSessionSnapshot] = useState('');
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const lock = useRef(false);
  const selected = sessions.find((entry) => entry.sessionId === selectedId);
  const busy = loading || working || disabled;
  const transferConfiguration = JSON.stringify({ settings, nextRequest });
  const usableTransfer = transferRequest === transferConfiguration ? transfer : null;
  const portableConfiguration = JSON.stringify({ selectedId, settings, nextRequest, portableBase, portableFingerprint, portableVersion, selectedVersion: selected?.version });
  const usablePortable = portableScope === portableConfiguration ? portable : null;
  useEffect(() => {
    let cancelled = false;
    void listSessions().then((items) => {
      if (!cancelled) { setSessions(items); setLoading(false); }
    }).catch(() => {
      if (!cancelled) { setError('Unable to load local sessions.'); setLoading(false); }
    });
    return () => { cancelled = true; };
  }, []);

  async function run(action: () => Promise<void> | Promise<boolean>, success: string, invalidate = true): Promise<void> {
    if (busy || lock.current) return;
    lock.current = true;
    setWorking(true); setError(null); setNotice(null);
    if (invalidate) { setTransfer(null); setPortable(null); }
    try { const completed = await action(); setNotice(completed === false ? 'Operation cancelled.' : success); }
    catch { setError('Session operation failed. Refresh the list and check the input.'); }
    finally { lock.current = false; setWorking(false); }
  }

  async function refresh(id = selectedId): Promise<void> {
    const items = await listSessions();
    setSessions(items);
    setSelectedId(items.some((entry) => entry.sessionId === id) ? id : '');
  }

  async function assertTransferCurrent(): Promise<void> {
    const current = await getSession(requireSelected().sessionId);
    if (!current || JSON.stringify(current) !== transferSessionSnapshot) {
      setTransfer(null);
      throw new Error('Session changed; regenerate transfer.');
    }
  }

  function requireSelected(): LogicalSession {
    if (!selected) throw new Error('Select a session first.');
    return selected;
  }

  async function restoreBackup(file: File): Promise<boolean> {
    if (!/\.json$/i.test(file.name) || file.size > 32 * 1024 * 1024) throw new Error('Invalid backup file.');
    const raw = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
    const incoming = parseSessionPackage(raw);
    const existing = await getSession(incoming.sessionId);
    if (existing) {
      // A separate explicit decision is required even when extra confirmations are disabled.
      if (!window.confirm('A local session with this ID exists. Replace it with the selected backup? This may discard newer work.')) return false;
      if (settings.confirmBeforeOverwrite && !window.confirm('Confirm replacement of the existing local session.')) return false;
      await importSessionPackage(raw, { replaceExisting: true, expectedExistingVersion: existing.version, expectedExistingUpdatedAt: existing.updatedAt });
    } else {
      if (!window.confirm('Restore this raw local backup? It may contain sensitive conversation data.')) return false;
      await importSessionPackage(raw);
    }
    await refresh(incoming.sessionId);
    return true;
  }

  return <div className="space-y-3 pt-3 text-xs" aria-label="Session management" aria-busy={busy}>
    <p className="text-zinc-400">Sessions are stored locally and may contain unredacted conversations. Save only data you are authorized to retain. Recent observed versions retain bounded raw snapshots (up to 12 / 8 MiB); older versions may be unavailable. Reset removes snapshots too.</p>
    {error ? <p role="alert" className="text-amber-300">{error}</p> : null}
    {notice ? <p role="status" className="text-emerald-300">{notice}</p> : null}
    <div className="flex flex-wrap gap-2">
      <label>Session title <input className={FIELD} value={title} disabled={busy} onChange={(event) => { setTitle(event.target.value); }} /></label>
      <button type="button" className={BUTTON} disabled={busy || !title.trim()} onClick={() => void run(async () => { const created = await createSession(title); setTitle(''); setLogicalBranch('main'); setPortableVersion(''); setPortableBase(''); setPortableFingerprint(''); await refresh(created.sessionId); }, 'Session created.')}>Create session</button>
      <button type="button" className={BUTTON} disabled={busy} onClick={() => void run(() => refresh(), 'Session list refreshed.')}>Refresh sessions</button>
    </div>
    <label className="block">Saved session <select className={FIELD} value={selectedId} disabled={busy} onChange={(event) => { setSelectedId(event.target.value); setTransfer(null); setPortable(null); setPortableVersion(''); setPortableBase(''); setPortableFingerprint(''); setLogicalBranch(sessions.find((entry) => entry.sessionId === event.target.value)?.activeBranchId ?? 'main'); }}>
      <option value="">Choose session</option>{sessions.map((entry) => <option key={entry.sessionId} value={entry.sessionId}>{entry.title} (v{entry.version})</option>)}
    </select></label>
    <label className="block">Logical branch for next import <input className={FIELD} value={logicalBranch} maxLength={128} disabled={busy} onChange={(event) => { setLogicalBranch(event.target.value); }} /><span className="block text-zinc-400">Separate branch names isolate working state. Existing source IDs cannot be moved between branches.</span></label>
    <label className="flex items-start gap-2"><input type="checkbox" checked={suppressKnownTransfers} disabled={busy} onChange={(event) => { setSuppressKnownTransfers(event.target.checked); }} />Omit exact, locally recorded request-free transfer prompts on the next import. Leave unchecked to preserve all messages.</label>
    <div className="flex flex-wrap gap-2">
      <button className={BUTTON} type="button" disabled={busy || !selected || !title.trim()} onClick={() => void run(async () => { const entry = requireSelected(); await renameSession(entry.sessionId, title); setTitle(''); await refresh(); }, 'Session renamed.')}>Rename selected</button>
      <button className={BUTTON} type="button" disabled={busy || !selected || !conversation || !logicalBranch.trim()} onClick={() => {
        if (!conversation || !window.confirm('Add the compiled source to the selected local session? Original conversation data may contain secrets.')) return;
        void run(async () => { await importConversationIntoSession(requireSelected().sessionId, conversation, logicalBranch.trim(), suppressKnownTransfers); await refresh(); }, 'Conversation imported.');
      }}>Add compiled conversation</button>
      <button className={BUTTON} type="button" disabled={busy || !selected} onClick={() => {
        if (window.confirm('Reset the selected session and remove its messages and context?')) void run(async () => { await resetSession(requireSelected().sessionId); await refresh(); }, 'Session reset.');
      }}>Reset session</button>
      <button className={BUTTON} type="button" disabled={busy || !selected} onClick={() => {
        if (window.confirm('Permanently delete the selected local session?')) void run(async () => { await deleteSession(requireSelected().sessionId); await refresh(''); }, 'Session deleted.');
      }}>Delete session</button>
      <button className={BUTTON} type="button" disabled={busy || !selected} onClick={() => {
        if (window.confirm('Download an unredacted session backup? It can contain private messages and credentials.')) void run(async () => { const json = await exportSessionPackage(requireSelected().sessionId); downloadLocalText(json, 'contextos-session-backup.json', 'application/json'); }, 'Raw backup download initiated.', false);
      }}>Export raw backup</button>
      <button className={BUTTON} type="button" disabled={busy || !selected} onClick={() => void run(async () => {
        const entry = await getSession(requireSelected().sessionId); if (!entry) throw new Error('Session unavailable.');
        const filtered = exportRedactedCIRJson(entry);
        downloadLocalText(JSON.stringify({ kind: 'redacted-session-report', disclaimer: filtered.disclaimer, data: JSON.parse(filtered.json) as unknown }, null, 2), 'contextos-session-redacted-report.json', 'application/json');
      }, 'Redacted report download initiated. Review before sharing.', false)}>Export redacted report (not a backup)</button>
    </div>
    <label className="block">Restore raw backup <input aria-label="Restore raw backup" type="file" accept=".json" disabled={busy} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void run(() => restoreBackup(file), 'Backup restored.'); }} /></label>
    {selected ? <>
      <details><summary>Version history ({selected.versionHistory.length})</summary><ol tabIndex={0} aria-label="Session version history" className="max-h-48 overflow-auto space-y-1 mt-2">{selected.versionHistory.map((record) => <li key={record.version}>v{record.version} · {record.summary} · {record.messageCount} messages · {record.createdAt}</li>)}</ol></details>
      <details><summary>Sources ({selected.sourceConnections.length})</summary><ul>{selected.sourceConnections.map((item) => <li key={item.connectionId}>{item.platform} · {item.sourceConversationId ?? 'Unknown source'} · {item.branchId}</li>)}</ul></details>
      <div className="rounded border border-zinc-700 p-3 space-y-2">
        <h3 className="font-medium">CRP 2.0 — structured transfer (experimental)</h3>
        <label className="block">Target version <select className={FIELD} value={portableVersion} disabled={busy} onChange={(event) => { setPortableVersion(event.target.value); setPortable(null); }}>
          <option value="">Current version</option>{(selected.retainedSnapshots ?? []).map((snapshot) => <option key={snapshot.version} value={String(snapshot.version)}>v{snapshot.version}</option>)}
        </select></label>
        <label className="block">Base version (leave blank for full transfer) <input className={FIELD} type="number" min={1} value={portableBase} disabled={busy} onChange={(event) => { setPortableBase(event.target.value); setPortable(null); }} /></label>
        <label className="block">Exact base fingerprint <input className={`${FIELD} w-full`} maxLength={64} value={portableFingerprint} disabled={busy} onChange={(event) => { setPortableFingerprint(event.target.value); setPortable(null); }} /></label>
        <p className="text-zinc-400">Historical targets support full envelopes only. A full envelope includes active records. A delta requires the retained base version and its exact portable fingerprint under the same privacy settings. This verifies local compatibility, not the AI's actual memory.</p>
        <button className={BUTTON} type="button" disabled={busy || (portableVersion !== '' && portableBase !== '') || (portableBase !== '' && (!Number.isSafeInteger(Number(portableBase)) || Number(portableBase) < 1 || !/^[a-f0-9]{64}$/u.test(portableFingerprint)))} onClick={() => void run(async () => {
          const current = await getSession(requireSelected().sessionId); if (!current) throw new Error('Session unavailable.');
          const target = portableVersion === '' ? current : readSessionAtVersion(current, Number(portableVersion));
          const { preparePortableTransfer: prepare } = await import('../core/protocol/crp2');
          const result = await prepare(target, {
            redactSecrets: settings.redactSecrets, excludeBehavioralContext: settings.excludeBehavioralContext,
            destinationLimitTokens: settings.destinationLimitTokens, reservedOutputTokens: settings.reservedOutputTokens,
            overheadAllowanceTokens: settings.overheadAllowanceTokens, nextUserRequest: nextRequest,
            ...(portableBase === '' ? {} : { baseVersion: Number(portableBase), baseFingerprint: portableFingerprint }),
          });
          setPortable(result); setPortableScope(portableConfiguration); setTransferSessionSnapshot(JSON.stringify(current));
        }, 'Portable envelope prepared. Review before sharing.')}>Prepare structured transfer</button>
        {usablePortable ? <div className="space-y-2">
          <p className="break-all">Target fingerprint: {usablePortable.envelope.targetFingerprint}</p>
          <p>{usablePortable.envelope.kind} · {usablePortable.tokenEstimate} tokens / {usablePortable.availablePromptBudgetTokens} available</p>
          {usablePortable.warnings.map((warning) => <p key={warning} className="text-amber-300">{warning}</p>)}
          {usablePortable.oversized ? <p role="alert">Envelope exceeds the configured budget. Copy disabled; adjust budget or use a smaller v1 checkpoint.</p> : null}
          <pre role="region" aria-label="Structured transfer preview" tabIndex={0} className="max-h-64 overflow-auto whitespace-pre-wrap break-words">{usablePortable.prompt}</pre>
          <button className={BUTTON} type="button" disabled={busy || usablePortable.oversized} onClick={() => {
            if (!usablePortable.envelope.target.redacted && !window.confirm('Copy unredacted portable state?')) return;
            void run(async () => { await assertTransferCurrent(); await navigator.clipboard.writeText(usablePortable.prompt); if (!nextRequest.trim() && portableVersion === '' && usablePortable.envelope.kind === 'full') await rememberCopiedTransfer(requireSelected(), usablePortable.prompt); }, 'Structured context copied.', false);
          }}>Copy structured context</button>
          <button className={BUTTON} type="button" disabled={busy} onClick={() => {
            if (!usablePortable.envelope.target.redacted && !window.confirm('Download unredacted portable state?')) return;
            void run(async () => { await assertTransferCurrent(); downloadLocalText(JSON.stringify(usablePortable.envelope, null, 2), 'contextos-crp2-envelope.json', 'application/json'); }, 'Structured envelope download initiated.', false);
          }}>Download CRP 2.0 envelope</button>
        </div> : null}
      </div>
      <div className="rounded border border-zinc-700 p-3 space-y-2">
        <h3 className="font-medium">Session transfer</h3>
        <label>Transfer type <select className={FIELD} value={mode} disabled={busy} onChange={(event) => { const value = event.target.value; setMode(value === 'checkpoint' || value === 'incremental-delta' ? value : 'full-session'); setTransfer(null); }}><option value="full-session">Full session</option><option value="incremental-delta">Incremental delta</option><option value="checkpoint">Checkpoint</option></select></label>
        {mode === 'incremental-delta' ? <label className="block">Known destination version <input className={FIELD} type="number" min={1} step={1} value={baseVersion} disabled={busy} onChange={(event) => { setBaseVersion(event.target.value); setTransfer(null); }} /><span className="block text-amber-300">A version number alone cannot prove destination identity. Use full transfer if uncertain.</span></label> : null}
        <p>{PRIVACY_DETECTION_DISCLAIMER}</p>
        <button className={BUTTON} type="button" disabled={busy || (mode === 'incremental-delta' && (!baseVersion.trim() || !Number.isSafeInteger(Number(baseVersion)) || Number(baseVersion) < 1))} onClick={() => void run(async () => {
          const current = await getSession(requireSelected().sessionId); if (!current) throw new Error('Session unavailable.');
          const result = await generateTransferPackage(current, mode, mode === 'incremental-delta' ? Number(baseVersion) : undefined, buildTransferOptions(settings, { nextUserRequest: nextRequest || undefined }));
          setTransfer(result); setTransferRequest(transferConfiguration); setTransferSessionSnapshot(JSON.stringify(current));
        }, 'Transfer prepared. Review the result.')}>Generate session transfer</button>
        {usableTransfer ? <div className="space-y-2">
          {usableTransfer.warnings.map((warning, index) => <p key={index} className="text-amber-300">{warning}</p>)}
          {usableTransfer.recommendedFallback ? <p role="status">Use a full-session transfer instead.</p> : <>
            <p>Version {usableTransfer.sessionVersion} · {usableTransfer.compilation?.tokenEstimate ?? 0} tokens</p>
            {usableTransfer.compilation?.oversized === true ? <p role="alert">Transfer exceeds the configured budget. Adjust budget or inspect a smaller context before copying.</p> : null}
            <pre role="region" aria-label="Session transfer preview" tabIndex={0} className="max-h-64 overflow-auto whitespace-pre-wrap break-words">{usableTransfer.prompt}</pre>
            <button className={BUTTON} type="button" disabled={busy || !usableTransfer.prompt || usableTransfer.compilation?.oversized === true} onClick={() => {
              if ((usableTransfer.compilation?.partialMessageIds?.length ?? 0) > 0 && !window.confirm('Copy incomplete message excerpts?')) return;
              if (usableTransfer.compilation?.privacyApplied !== true && !window.confirm('Copy unredacted session context to the clipboard?')) return;
              void run(async () => { await assertTransferCurrent(); await navigator.clipboard.writeText(usableTransfer.prompt); if (!nextRequest.trim() && usableTransfer.mode === 'full-session') await rememberCopiedTransfer(requireSelected(), usableTransfer.prompt); }, 'Session context copied.', false);
            }}>Copy session context</button>
            <button className={BUTTON} type="button" disabled={busy || !usableTransfer.delta} onClick={() => {
              if (usableTransfer.compilation?.privacyApplied !== true && !window.confirm('Download the unredacted structured delta?')) return;
              void run(async () => { await assertTransferCurrent(); downloadLocalText(JSON.stringify(usableTransfer.delta, null, 2), 'contextos-session-delta.json', 'application/json'); }, 'Delta download initiated.', false);
            }}>Download structured delta</button>
          </>}
        </div> : null}
      </div>
    </> : null}
  </div>;
}
