import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import OptionsApp from '../../entrypoints/options/App';
import { App as PopupApp } from '../../entrypoints/popup/App';

describe('ContextOS Popup and Options UI', () => {
  it('renders popup and generates context from pasted transcript', async () => {
    render(<PopupApp />);
    expect(screen.getByText('ContextOS')).toBeInTheDocument();

    const textarea = screen.getByLabelText(/Import Conversation/i);
    fireEvent.change(textarea, {
      target: { value: 'User: We will use TypeScript.\nAssistant: Sounds good!' },
    });

    const generateBtn = screen.getByRole('button', { name: /Generate Context/i });
    fireEvent.click(generateBtn);

    await waitFor(() => {
      expect(screen.getByRole('region', { name: 'Capture Result' })).toBeInTheDocument();
    });
    expect(screen.getByText(/2 messages/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Copy Context/i })).not.toBeDisabled();
  });

  it('renders options page', () => {
    render(<OptionsApp />);
    expect(screen.getByText('ContextOS Settings')).toBeInTheDocument();
  });
});
