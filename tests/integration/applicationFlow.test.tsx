import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { App as Popup } from '../../entrypoints/popup/App';
import * as messaging from '../../utils/messaging';
import { DEFAULT_SETTINGS, saveSettings } from '../../utils/storage';
import { buildPipelineOptions } from '../../utils/compilationSettings';
import { runContextOSPipeline } from '../../core/compiler/pipelineOrchestrator';

const source = 'User: We will use React.\nAssistant: React is selected.\nUser: Continue with React.';

describe('Milestone 8 application settings integration', () => {
  it('loads saved defaults in Popup and forwards the selected format to production compilation', async () => {
    const saved = await saveSettings({ outputFormat: 'plain-text', defaultCompilationMode: 'raw', redactSecrets: true, destinationLimitTokens: 8000, reservedOutputTokens: 1000, overheadAllowanceTokens: 0 });
    vi.spyOn(messaging, 'sendRuntimeMessage').mockResolvedValue({ ok: true, type: 'SETTINGS', data: saved });
    render(<Popup />);
    await waitFor(() => { expect(screen.getByRole('button', { name: 'Generate Context' })).not.toBeDisabled(); });
    expect(screen.getByLabelText('Transfer Mode')).toHaveValue('raw');
    expect(screen.getByLabelText('Output format')).toHaveValue('plain-text');
    fireEvent.change(screen.getByLabelText(/Import Conversation/i), { target: { value: source } });
    fireEvent.click(screen.getByRole('button', { name: 'Generate Context' }));
    expect(await screen.findByRole('region', { name: 'Capture Result' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Output format'), { target: { value: 'markdown' } });
    expect(screen.queryByRole('region', { name: 'Capture Result' })).not.toBeInTheDocument();
  });
  it('fails closed on settings failure and recovers on explicit retry', async () => {
    vi.spyOn(messaging, 'sendRuntimeMessage').mockResolvedValueOnce({ ok: false, error: { code: 'UNAVAILABLE', message: 'synthetic-private-detail' } }).mockResolvedValue({ ok: true, type: 'SETTINGS', data: DEFAULT_SETTINGS });
    render(<Popup />);
    expect(await screen.findByRole('alert')).not.toHaveTextContent('synthetic-private-detail');
    expect(screen.getByRole('button', { name: 'Generate Context' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Retry settings' }));
    await waitFor(() => { expect(screen.getByRole('button', { name: 'Generate Context' })).not.toBeDisabled(); });
  });
  it('adds optional source evidence annotations without removing decision status labels', async () => {
    const withEvidence = await runContextOSPipeline({ rawContent: source }, buildPipelineOptions({ ...DEFAULT_SETTINGS, includeEvidenceMarkers: true }));
    const withoutEvidence = await runContextOSPipeline({ rawContent: source }, buildPipelineOptions({ ...DEFAULT_SETTINGS, includeEvidenceMarkers: false }));
    expect(withEvidence.finalPrompt).toContain('[Evidence:');
    expect(withoutEvidence.finalPrompt).not.toContain('[Evidence:');
    expect(withoutEvidence.compiled.includedSections).toContain('G');
    expect(withEvidence.compiled.contentIntegrityHash).not.toBe(withoutEvidence.compiled.contentIntegrityHash);
  });
});
