import { useEffect, useState } from 'react';
import type { ResolvedExtensionSettings } from '../types/extension';
import { loadCompilationSettings } from './compilationSettings';

export function useCompilationPreferences() {
  const [settings, setSettings] = useState<ResolvedExtensionSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    void loadCompilationSettings().then((loaded) => {
      if (!cancelled) { setSettings(loaded); setLoading(false); }
    }).catch(() => {
      if (!cancelled) { setSettings(null); setError('Unable to load settings. Retry or restore defaults in Settings.'); setLoading(false); }
    });
    return () => { cancelled = true; };
  }, [attempt]);
  function retry(): void {
    setLoading(true); setError(null); setSettings(null); setAttempt((previous) => previous + 1);
  }
  return { settings, loading, error, retry };
}
