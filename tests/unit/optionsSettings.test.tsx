import { fireEvent, render, screen } from '@testing-library/react'; import { describe, expect, it, vi } from 'vitest';
import App from '../../entrypoints/options/App';
import * as messaging from '../../utils/messaging';
import { loadSettings, resetSettings, saveSettings } from '../../utils/storage';

describe('Settings interface', () => {
  it('validates draft budgets and persists all three fields together', async () => {
    const send = vi.spyOn(messaging, 'sendRuntimeMessage').mockImplementation(async (request) => {
      if (request.type === 'GET_SETTINGS') return { ok: true, type: 'SETTINGS', data: await loadSettings() };
      if (request.type === 'UPDATE_SETTINGS') return { ok: true, type: 'SETTINGS', data: await saveSettings(request.payload) };
      if (request.type === 'RESET_SETTINGS') return { ok: true, type: 'SETTINGS', data: await resetSettings() };
      return { ok: false, error: { code: 'INVALID_REQUEST', message: 'Unsupported test request.' } };
    });
    render(<App />);
    const limit = await screen.findByLabelText('Destination token limit');
    const reserve = screen.getByLabelText('Reserved output tokens');
    const overhead = screen.getByLabelText('Overhead allowance');
    const save = screen.getByRole('button', { name: 'Save Token Budget' });
    fireEvent.change(limit, { target: { value: '1000' } });
    expect(save).toBeDisabled();
    fireEvent.change(reserve, { target: { value: '100' } });
    fireEvent.change(overhead, { target: { value: '50' } });
    expect(save).not.toBeDisabled();
    fireEvent.click(save);
    expect(await screen.findByText('Token budget saved locally.')).toBeInTheDocument();
    expect(send).toHaveBeenCalledWith({ type: 'UPDATE_SETTINGS', payload: { destinationLimitTokens: 1000, reservedOutputTokens: 100, overheadAllowanceTokens: 50 } });
    expect((await loadSettings()).destinationLimitTokens).toBe(1000);
  });
});
