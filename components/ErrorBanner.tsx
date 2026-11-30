import type { ReactElement } from 'react';

interface ErrorBannerProps {
  message: string;
}

export function ErrorBanner({ message }: ErrorBannerProps): ReactElement {
  return (
    <div
      role="alert"
      className="rounded-lg border border-rose-500/40 bg-rose-950/60 px-3 py-2 text-xs text-rose-200"
    >
      <p className="font-medium text-rose-100">Operation failed</p>
      <p className="mt-0.5 text-rose-200/90">{message}</p>
    </div>
  );
}
