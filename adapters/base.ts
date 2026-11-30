import type {
  CaptureInput,
  CaptureResult,
  CompatibilityResult,
  PlatformCapabilities,
  PlatformId,
} from '../types/capture';

export interface PlatformAdapter {
  readonly id: string;
  readonly platform: PlatformId;
  readonly priority: number;
  getCapabilities(): PlatformCapabilities;
  detectCompatibility(input: CaptureInput): CompatibilityResult;
  capture(input: CaptureInput): CaptureResult;
}
