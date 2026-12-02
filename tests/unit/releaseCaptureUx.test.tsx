import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { CaptureImporter } from '../../components/CaptureImporter';
import type { CaptureInput } from '../../types/capture';

const rawContent = JSON.stringify([
  { title: 'Private unrelated chat', messages: [{ role: 'user', content: 'UNSELECTED' }] },
  { title: 'Development chat', messages: [{ role: 'user', content: 'Selected conversation' }] },
]);

function Harness() {
  const [source, setSource] = useState<CaptureInput>({ rawContent, captureMethod: 'file-import', filename: 'conversations.json' });
  return <><CaptureImporter source={source} onChange={setSource} disabled={false} onReadingChange={() => undefined} /><output aria-label="Current source">{source.rawContent}</output></>;
}

const originalConfirmDescriptor = Object.getOwnPropertyDescriptor(window, 'confirm');

afterEach(() => {
  vi.restoreAllMocks();
  if (originalConfirmDescriptor) {
    Object.defineProperty(window, 'confirm', originalConfirmDescriptor);
  } else {
    Reflect.deleteProperty(window, 'confirm');
  }
});

it('searches export titles and isolates only the explicitly selected conversation', () => {
  render(<Harness />);
  expect(screen.getByRole('button', { name: 'Keep only selected conversation' })).toBeDisabled();
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search conversation titles' }), { target: { value: 'development' } });
  expect(screen.queryByRole('option', { name: 'Private unrelated chat' })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Select conversation'), { target: { value: '1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Keep only selected conversation' }));
  expect(screen.getByLabelText('Current source')).toHaveTextContent('Selected conversation');
  expect(screen.getByLabelText('Current source')).not.toHaveTextContent('UNSELECTED');
  expect(screen.queryByLabelText('Select conversation')).not.toBeInTheDocument();
});

it('requires confirmation before clearing the imported source', () => {
  const confirm = vi.fn<(message?: string) => boolean>().mockReturnValue(false);
  Object.defineProperty(window, 'confirm', {
    configurable: true,
    writable: true,
    value: confirm,
  });
  render(<Harness />);
  fireEvent.click(screen.getByRole('button', { name: 'Clear imported source' }));
  expect(screen.getByLabelText('Current source')).toHaveTextContent('UNSELECTED');
  confirm.mockReturnValue(true);
  fireEvent.click(screen.getByRole('button', { name: 'Clear imported source' }));
  expect(screen.getByLabelText('Current source')).toBeEmptyDOMElement();
});
