import type { CaptureInput, PlatformCapabilities } from '../types/capture';
import type { PlatformAdapter } from './base';
import {
  chatGptExportAdapter,
  genericJsonAdapter,
  markdownTranscriptAdapter,
  pastedTextAdapter,
} from './importerAdapters';
import { preparedPlatformAdapters } from './platformDescriptors';

export interface AdapterDetectionMatch {
  adapter: PlatformAdapter;
  confidence: number;
  reason: string;
}

export class AdapterRegistry {
  private readonly adapters = new Map<string, PlatformAdapter>();

  register(adapter: PlatformAdapter): void {
    this.adapters.set(adapter.id, adapter);
  }

  getAdapter(id: string): PlatformAdapter | undefined {
    return this.adapters.get(id);
  }

  listAdapters(): PlatformAdapter[] {
    return Array.from(this.adapters.values()).sort((a, b) => b.priority - a.priority);
  }

  listCapabilities(): PlatformCapabilities[] {
    return this.listAdapters().map((adapter) => adapter.getCapabilities());
  }

  detectBestAdapter(input: CaptureInput): AdapterDetectionMatch | null {
    const candidates: AdapterDetectionMatch[] = [];
    for (const adapter of this.listAdapters()) {
      const detection = adapter.detectCompatibility(input);
      if (detection.compatible && detection.confidence > 0) {
        candidates.push({
          adapter,
          confidence: detection.confidence,
          reason: detection.reason,
        });
      }
    }

    if (candidates.length === 0) {
      return null;
    }

    candidates.sort((a, b) => {
      if (b.confidence !== a.confidence) {
        return b.confidence - a.confidence;
      }
      return b.adapter.priority - a.adapter.priority;
    });

    return candidates[0] ?? null;
  }
}

export function createDefaultAdapterRegistry(): AdapterRegistry {
  const registry = new AdapterRegistry();
  registry.register(chatGptExportAdapter);
  registry.register(genericJsonAdapter);
  registry.register(markdownTranscriptAdapter);
  registry.register(pastedTextAdapter);
  for (const prepared of preparedPlatformAdapters) {
    registry.register(prepared);
  }
  return registry;
}

export const defaultAdapterRegistry = createDefaultAdapterRegistry();
