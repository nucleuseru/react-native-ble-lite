import {
  BleLiteError,
  DEFAULT_FRAME_INTERVAL_MS,
  DEFAULT_REASSEMBLY_TIMEOUT_MS,
  DEFAULT_REPEAT_COUNT,
  DEFAULT_REPLAY_WINDOW_SIZE,
  DEFAULT_SERVICE_UUID,
  DEFAULT_TTL_MS,
  KEY_BYTE_LENGTH,
  normalizeBroadcastOptions,
  normalizeChannelConfig,
  normalizeScanOptions,
  parseBluetoothState,
  parseBroadcastState,
  parseFramingMode,
  type BroadcastOptions,
  type ScanOptions,
} from '../validation';

const validPsk = new Uint8Array(KEY_BYTE_LENGTH).fill(66);

function invalidBroadcastOptions(json: string): BroadcastOptions {
  return JSON.parse(json);
}

function invalidScanOptions(json: string): ScanOptions {
  return JSON.parse(json);
}

describe('normalizeChannelConfig', () => {
  it('applies defaults and uppercases serviceUuid', () => {
    const normalized = normalizeChannelConfig({ psk: validPsk, serviceUuid: ' a1b2 ' });
    expect(normalized).toStrictEqual({
      pskBase64: Buffer.from(validPsk).toString('base64'),
      serviceUuid: 'A1B2',
      reassemblyTimeoutMs: DEFAULT_REASSEMBLY_TIMEOUT_MS,
      replayWindowSize: DEFAULT_REPLAY_WINDOW_SIZE,
    });
    expect(normalizeChannelConfig({ psk: validPsk }).serviceUuid).toBe(DEFAULT_SERVICE_UUID);
  });

  it('rejects invalid key length and serviceUuid', () => {
    expect(() => normalizeChannelConfig({ psk: new Uint8Array(16) })).toThrow(BleLiteError);
    expect(() => normalizeChannelConfig({ psk: validPsk, serviceUuid: 'ZZZZ' })).toThrow(
      BleLiteError,
    );
    expect(() => normalizeChannelConfig({ psk: validPsk, serviceUuid: 'B1E' })).toThrow(
      BleLiteError,
    );
  });

  it('rejects out-of-range reassembly timeout and replay window', () => {
    expect(() => normalizeChannelConfig({ psk: validPsk, reassemblyTimeoutMs: 500 })).toThrow(
      BleLiteError,
    );
    expect(() => normalizeChannelConfig({ psk: validPsk, reassemblyTimeoutMs: 150_000 })).toThrow(
      BleLiteError,
    );
    expect(() => normalizeChannelConfig({ psk: validPsk, replayWindowSize: 8 })).toThrow(
      BleLiteError,
    );
    expect(() => normalizeChannelConfig({ psk: validPsk, replayWindowSize: 65 })).toThrow(
      BleLiteError,
    );
    expect(() => normalizeChannelConfig({ psk: validPsk, replayWindowSize: 32.5 })).toThrow(
      BleLiteError,
    );
  });
});

describe('normalizeBroadcastOptions', () => {
  it('applies defaults and preserves valid overrides', () => {
    expect(normalizeBroadcastOptions()).toStrictEqual({
      frameIntervalMs: DEFAULT_FRAME_INTERVAL_MS,
      repeatCount: DEFAULT_REPEAT_COUNT,
      ttlMs: DEFAULT_TTL_MS,
      txPowerLevel: 'medium',
      preferMultiFrame: false,
    });
    expect(
      normalizeBroadcastOptions({
        frameIntervalMs: 50,
        repeatCount: 0,
        ttlMs: 0,
        txPowerLevel: 'high',
        preferMultiFrame: true,
      }),
    ).toStrictEqual({
      frameIntervalMs: 50,
      repeatCount: 0,
      ttlMs: 0,
      txPowerLevel: 'high',
      preferMultiFrame: true,
    });
    expect(normalizeBroadcastOptions({ txPowerLevel: 'low' }).txPowerLevel).toBe('low');
  });

  it('rejects out-of-range numeric broadcast options', () => {
    expect(() => normalizeBroadcastOptions({ frameIntervalMs: 10 })).toThrow(BleLiteError);
    expect(() => normalizeBroadcastOptions({ frameIntervalMs: 5000 })).toThrow(BleLiteError);
    expect(() => normalizeBroadcastOptions({ repeatCount: -1 })).toThrow(BleLiteError);
    expect(() => normalizeBroadcastOptions({ repeatCount: 25 })).toThrow(BleLiteError);
    expect(() => normalizeBroadcastOptions({ ttlMs: 400_000 })).toThrow(BleLiteError);
  });

  it('rejects negative ttlMs and invalid txPowerLevel', () => {
    const invalidTx = invalidBroadcastOptions('{"txPowerLevel":"ultra"}');
    expect(() => normalizeBroadcastOptions({ ttlMs: -1 })).toThrow(BleLiteError);
    expect(() => normalizeBroadcastOptions(invalidTx)).toThrow(BleLiteError);
  });
});

describe('normalizeScanOptions and state parsers', () => {
  it('normalizes valid scan modes and rejects invalid ones', () => {
    const invalidScan = invalidScanOptions('{"scanMode":"turbo"}');
    expect(normalizeScanOptions()).toStrictEqual({ scanMode: 'low-latency' });
    expect(normalizeScanOptions({ scanMode: 'low-power' })).toStrictEqual({
      scanMode: 'low-power',
    });
    expect(normalizeScanOptions({ scanMode: 'balanced' })).toStrictEqual({
      scanMode: 'balanced',
    });
    expect(() => normalizeScanOptions(invalidScan)).toThrow(BleLiteError);
  });

  it('parses BluetoothState values with fallback to unknown', () => {
    const inputs = ['poweredOn', 'poweredOff', 'unauthorized', 'unsupported', 'resetting', 'x'];
    expect(inputs.map((v) => parseBluetoothState(v))).toStrictEqual([
      'poweredOn',
      'poweredOff',
      'unauthorized',
      'unsupported',
      'resetting',
      'unknown',
    ]);
  });

  it('parses FramingMode and BroadcastState values with safe fallbacks', () => {
    expect(['single-frame', 'multi-frame', 'other'].map((v) => parseFramingMode(v))).toStrictEqual([
      'single-frame',
      'multi-frame',
      'multi-frame',
    ]);
    expect(
      ['started', 'completed', 'stopped', 'error', 'other'].map((v) => parseBroadcastState(v)),
    ).toStrictEqual(['started', 'completed', 'stopped', 'error', 'error']);
  });
});
