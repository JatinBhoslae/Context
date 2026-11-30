import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import OptionsApp from '../../entrypoints/options/App';
import PopupApp from '../../entrypoints/popup/App';
import { registerRuntimeMessageListener } from '../../utils/backgroundHandler';

describe('Extension UI components', () => {
  beforeEach(() => {
    registerRuntimeMessageListener();
  });

  it('renders popup status, settings summary, and Phase 1 boundary note', async () => {
    render(<PopupApp />);

    expect(screen.getByRole('heading', { name: 'ContextOS' })).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('Offline Ready')).toBeInTheDocument();
    });

    expect(screen.getByText('Markdown')).toBeInTheDocument();
    expect(screen.getByText('Strict Local')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Generate Context' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Settings' })).toBeEnabled();

    // Test interactive local conversation capture inside popup
    const inputArea = screen.getByPlaceholderText(/Paste conversation text/i);
    fireEvent.change(inputArea, {
      target: { value: 'You: Keep strict types.\nAssistant: Confirmed, strict mode enabled.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Capture Input' }));

    await waitFor(() => {
      expect(screen.getByRole('region', { name: 'Capture Result' })).toBeInTheDocument();
    });
    expect(screen.getByLabelText('Captured Messages Preview')).toHaveTextContent(
      'Confirmed, strict mode enabled.',
    );

    // Malformed JSON displays explicit error banner
    fireEvent.change(inputArea, { target: { value: '{"broken": [' } });
    fireEvent.click(screen.getByRole('button', { name: 'Capture Input' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/Malformed JSON/i);
  });

  it('renders options page, updates preferences, and resets to defaults', async () => {
    render(<OptionsApp />);

    await waitFor(() => {
      expect(screen.getByLabelText(/Plain Text/i)).toBeInTheDocument();
    });

    const plainTextRadio = screen.getByRole('radio', { name: /Plain Text/i });
    fireEvent.click(plainTextRadio);

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Settings saved locally.');
    });
    expect(plainTextRadio).toBeChecked();

    const resetButton = screen.getByRole('button', { name: 'Reset to Defaults' });
    fireEvent.click(resetButton);

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Settings reset to defaults.');
    });
    expect(screen.getByRole('radio', { name: /^Markdown/i })).toBeChecked();
  });
});
