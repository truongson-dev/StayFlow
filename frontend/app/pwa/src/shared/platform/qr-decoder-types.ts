import type { QrGuidance } from './qr-quality-analysis';
export interface DecodedQr {
  data: string;
  cornerPoints: Array<{ x: number; y: number }>;
}
export interface QrFrameResult {
  codes: DecodedQr[];
  guidance?: QrGuidance;
}
export type QrWorkerRequest =
  | { id: number; type: 'init' }
  | { id: number; type: 'frame'; width: number; height: number; buffer: ArrayBuffer; qualityHints: boolean };
export interface QrWorkerResponse {
  id: number;
  result?: QrFrameResult;
  error?: string;
}
