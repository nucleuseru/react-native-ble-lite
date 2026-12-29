import { encodeBase64, type ReadonlyBytes } from './encoding';
import type {
  NativeBroadcastOptions,
  NativeChannelConfig,
  NativeScanOptions,
} from './NativeBleLite';

export const KEY_BYTE_LENGTH = 32;
export const SINGLE_FRAME_MAX_PAYLOAD_BYTES = 3;
export const MAX_MESSAGE_BYTES = 2048;
export const DEFAULT_SERVICE_UUID = 'B1E1';
export const DEFAULT_REASSEMBLY_TIMEOUT_MS = 15_000;
export const DEFAULT_REPLAY_WINDOW_SIZE = 64;
export const DEFAULT_FRAME_INTERVAL_MS = 150;
export const DEFAULT_REPEAT_COUNT = 3;
export const DEFAULT_TTL_MS = 30_000;

const MIN_REASSEMBLY_TIMEOUT_MS = 1000;
const MAX_REASSEMBLY_TIMEOUT_MS = 120_000;
const MIN_REPLAY_WINDOW_SIZE = 16;
const MAX_REPLAY_WINDOW_SIZE = 64;
const MIN_FRAME_INTERVAL_MS = 50;
const MAX_FRAME_INTERVAL_MS = 2000;
const MIN_REPEAT_COUNT = 0;
const MAX_REPEAT_COUNT = 20;
const MIN_TTL_MS = 0;
const MAX_TTL_MS = 300_000;
const SERVICE_UUID_PATTERN = /^[0-9A-Fa-f]{4}$/u;

export type BleLiteErrorCode =
  | 'BLE_UNAVAILABLE'
  | 'BLUETOOTH_OFF'
  | 'PERMISSION_DENIED'
  | 'NOT_CONFIGURED'
  | 'INVALID_KEY'
  | 'INVALID_SERVICE_UUID'
  | 'INVALID_PAYLOAD'
  | 'INVALID_OPTIONS'
  | 'CRYPTO_ERROR'
  | 'ADVERTISE_FAILED'
  | 'SCAN_FAILED';

export type BluetoothState =
  | 'poweredOn'
  | 'poweredOff'
  | 'unauthorized'
  | 'unsupported'
  | 'resetting'
  | 'unknown';

export type FramingMode = 'single-frame' | 'multi-frame';
export type TxPowerLevel = 'low' | 'medium' | 'high';
export type ScanMode = 'low-power' | 'balanced' | 'low-latency';
export type BroadcastState = 'started' | 'completed' | 'stopped' | 'error';

export interface ChannelConfig {
  /** 32-byte (256-bit) pre-shared key provisioned out-of-band. */
  readonly psk: ReadonlyBytes;
  /** 16-bit Service UUID as 4 hex characters (default `'B1E1'`). */
  readonly serviceUuid?: string;
  /** Reassembly timeout in ms for incomplete multi-frame messages (default `15000`). */
  readonly reassemblyTimeoutMs?: number;
  /** RFC 6479 sliding anti-replay window size, 16..64 (default `64`). */
  readonly replayWindowSize?: number;
}

export interface BroadcastOptions {
  /** Milliseconds each frame is advertised before rotating (50..2000, default `150`). */
  readonly frameIntervalMs?: number;
  /** Full frame-carousel cycles; 0 = continuous until stopped (0..20, default `3`). */
  readonly repeatCount?: number;
  /** Maximum broadcast duration in ms; 0 = unlimited (0..300000, default `30000`). */
  readonly ttlMs?: number;
  /** Android TX power hint (ignored on iOS; default `'medium'`). */
  readonly txPowerLevel?: TxPowerLevel;
  /** Force multi-frame AES-256-GCM even for 0..3 byte payloads (default `false`). */
  readonly preferMultiFrame?: boolean;
}

export interface BroadcastHandle {
  readonly broadcastId: string;
  readonly frameCount: number;
  readonly mode: FramingMode;
}

export interface ScanOptions {
  /** Android scan mode (default `'low-latency'`). */
  readonly scanMode?: ScanMode;
}

export interface SecureMessage {
  readonly payload: ReadonlyBytes;
  readonly senderId: string;
  readonly sequence: number;
  readonly rssi: number;
  readonly receivedAt: number;
  readonly mode: FramingMode;
  readonly frameCount: number;
}

export interface BroadcastStateEvent {
  readonly broadcastId: string;
  readonly state: BroadcastState;
  readonly errorCode: string | null;
  readonly errorMessage: string | null;
}

export interface ProtocolErrorEvent {
  readonly code: string;
  readonly message: string;
}

export interface BleSubscription {
  readonly remove: () => void;
}

/**
 * Typed error raised on invalid input or native BLE/cryptography failures.
 */
export class BleLiteError extends Error {
  public readonly code: BleLiteErrorCode;

  public constructor(code: BleLiteErrorCode, message: string) {
    super(message);
    this.name = 'BleLiteError';
    this.code = code;
  }
}

interface IntRange {
  readonly min: number;
  readonly max: number;
  readonly name: string;
}

function assertIntInRange(value: number, range: IntRange): number {
  if (!Number.isInteger(value) || value < range.min || value > range.max) {
    throw new BleLiteError(
      'INVALID_OPTIONS',
      `${range.name} must be an integer between ${String(range.min)} and ${String(range.max)}.`,
    );
  }
  return value;
}

export function parseBluetoothState(value: string): BluetoothState {
  switch (value) {
    case 'poweredOn':
    case 'poweredOff':
    case 'unauthorized':
    case 'unsupported':
    case 'resetting': {
      return value;
    }
    default: {
      return 'unknown';
    }
  }
}

export function parseFramingMode(value: string): FramingMode {
  return value === 'single-frame' ? 'single-frame' : 'multi-frame';
}

export function parseBroadcastState(value: string): BroadcastState {
  switch (value) {
    case 'started':
    case 'completed':
    case 'stopped':
    case 'error': {
      return value;
    }
    default: {
      return 'error';
    }
  }
}

export function normalizeChannelConfig(config: ChannelConfig): NativeChannelConfig {
  if (config.psk.byteLength !== KEY_BYTE_LENGTH) {
    throw new BleLiteError(
      'INVALID_KEY',
      `Pre-shared key must be exactly ${String(KEY_BYTE_LENGTH)} bytes.`,
    );
  }

  const rawUuid = (config.serviceUuid ?? DEFAULT_SERVICE_UUID).trim();
  if (!SERVICE_UUID_PATTERN.test(rawUuid)) {
    throw new BleLiteError(
      'INVALID_SERVICE_UUID',
      'serviceUuid must be a 4-character hexadecimal 16-bit UUID (e.g. "B1E1").',
    );
  }

  return {
    pskBase64: encodeBase64(config.psk),
    serviceUuid: rawUuid.toUpperCase(),
    reassemblyTimeoutMs: assertIntInRange(
      config.reassemblyTimeoutMs ?? DEFAULT_REASSEMBLY_TIMEOUT_MS,
      {
        min: MIN_REASSEMBLY_TIMEOUT_MS,
        max: MAX_REASSEMBLY_TIMEOUT_MS,
        name: 'reassemblyTimeoutMs',
      },
    ),
    replayWindowSize: assertIntInRange(config.replayWindowSize ?? DEFAULT_REPLAY_WINDOW_SIZE, {
      min: MIN_REPLAY_WINDOW_SIZE,
      max: MAX_REPLAY_WINDOW_SIZE,
      name: 'replayWindowSize',
    }),
  };
}

export function normalizeBroadcastOptions(options?: BroadcastOptions): NativeBroadcastOptions {
  const txPowerLevel = options?.txPowerLevel ?? 'medium';
  if (txPowerLevel !== 'low' && txPowerLevel !== 'medium' && txPowerLevel !== 'high') {
    throw new BleLiteError('INVALID_OPTIONS', 'txPowerLevel must be "low", "medium", or "high".');
  }

  return {
    frameIntervalMs: assertIntInRange(options?.frameIntervalMs ?? DEFAULT_FRAME_INTERVAL_MS, {
      min: MIN_FRAME_INTERVAL_MS,
      max: MAX_FRAME_INTERVAL_MS,
      name: 'frameIntervalMs',
    }),
    repeatCount: assertIntInRange(options?.repeatCount ?? DEFAULT_REPEAT_COUNT, {
      min: MIN_REPEAT_COUNT,
      max: MAX_REPEAT_COUNT,
      name: 'repeatCount',
    }),
    ttlMs: assertIntInRange(options?.ttlMs ?? DEFAULT_TTL_MS, {
      min: MIN_TTL_MS,
      max: MAX_TTL_MS,
      name: 'ttlMs',
    }),
    txPowerLevel,
    preferMultiFrame: options?.preferMultiFrame ?? false,
  };
}

export function normalizeScanOptions(options?: ScanOptions): NativeScanOptions {
  const scanMode = options?.scanMode ?? 'low-latency';
  if (scanMode !== 'low-power' && scanMode !== 'balanced' && scanMode !== 'low-latency') {
    throw new BleLiteError(
      'INVALID_OPTIONS',
      'scanMode must be "low-power", "balanced", or "low-latency".',
    );
  }
  return { scanMode };
}
