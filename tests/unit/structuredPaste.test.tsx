import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import StructuredPaste from '../../components/StructuredPaste';
import type { CaptureInput } from '../../types/capture';

it('previews supplied roles before changing the current source and rejects ambiguous input', () => {
  const onChange = vi.fn<(source: CaptureInput) => void>();
  render(<StructuredPaste disabled={false} onChange={onChange} />);
  const input = screen.getByLabelText('Paste rich conversation');
  fireEvent.paste(input, { clipboardData: { getData: () => '<div data-contextos-role="user">Question</div><div data-contextos-role="assistant">Answer</div>' } });
  expect(screen.getByRole('list', { name: 'Detected turns' })).toHaveTextContent('Question');
  expect(onChange).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Use structured turns' }));
  expect(onChange).toHaveBeenCalledTimes(1);
  expect(onChange.mock.calls[0]?.[0].captureMethod).toBe('html-conversion');
  fireEvent.paste(input, { clipboardData: { getData: () => '<p>Unmarked conversation</p>' } });
  expect(screen.getByRole('status')).toHaveTextContent('Current source is unchanged');
  expect(onChange).toHaveBeenCalledTimes(1);
});
