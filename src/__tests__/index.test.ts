import {
  mockClearReplayCache,
  mockConfigure,
  mockDestroy,
  mockGenerateKey,
  mockGetBluetoothState,
  mockIsAvailable,
  mockOnBluetoothStateChangedEmitter,
  mockOnBroadcastStateChangedEmitter,
  mockOnErrorEmitter,
  mockOnMessageReceivedEmitter,
  mockRotateIdentity,
  mockStartBroadcast,
  mockStartScanning,
  mockStopBroadcast,
  mockStopScanning,
  type TurboModuleRegistry,
} from '../__mocks__/react-native';
import {
  BleLiteError,
  DEFAULT_FRAME_INTERVAL_MS,
  DEFAULT_REASSEMBLY_TIMEOUT_MS,
  DEFAULT_REPEAT_COUNT,
  DEFAULT_REPLAY_WINDOW_SIZE,
  DEFAULT_SERVICE_UUID,
  DEFAULT_TTL_MS,
  KEY_BYTE_LENGTH,
  MAX_MESSAGE_BYTES,
  SINGLE_FRAME_MAX_PAYLOAD_BYTES,
  clearReplayCache,
  configure,
  decodeBase64,
  decodeUtf8,
  destroy,
  encodeBase64,
  encodeUtf8,
  generateKey,
  getBluetoothState,
  isAvailable,
  onBluetoothStateChanged,
  onBroadcastStateChanged,
  onError,
  onMessageReceived,
  rotateIdentity,
  startBroadcast,
  startScanning,
  stopBroadcast,
  stopScanning,
} from '../index';

describe('ble-lite registration and lifecycle', () => {
  it('registers the BleLite TurboModule via TurboModuleRegistry.getEnforcing', () => {
    jest.isolateModules(() => {
      const rn = jest.requireActual<{
        TurboModuleRegistry: typeof TurboModuleRegistry;
      }>('react-native');
      jest.requireActual('../index');
      expect(rn.TurboModuleRegistry.getEnforcing).toHaveBeenCalledWith('BleLite');
    });
  });

  it('delegates isAvailable(), getBluetoothState(), and generateKey()', async () => {
    mockIsAvailable.mockReturnValueOnce(true);
    expect(isAvailable()).toBe(true);

    mockGetBluetoothState.mockResolvedValueOnce('poweredOff');
    await expect(getBluetoothState()).resolves.toBe('poweredOff');

    const rawKey = new Uint8Array(KEY_BYTE_LENGTH).fill(7);
    mockGenerateKey.mockResolvedValueOnce(encodeBase64(rawKey));
    await expect(generateKey()).resolves.toStrictEqual(rawKey);
  });

  it('configures channel, rotates identity, clears replay cache, and destroys', async () => {
    const psk = new Uint8Array(KEY_BYTE_LENGTH).fill(9);
    await configure({ psk, serviceUuid: 'fe50' });
    expect(mockConfigure).toHaveBeenCalledWith({
      pskBase64: encodeBase64(psk),
      serviceUuid: 'FE50',
      reassemblyTimeoutMs: 15_000,
      replayWindowSize: 64,
    });
    await expect(rotateIdentity()).resolves.toBe('DEADBEEF');
    expect(mockRotateIdentity).toHaveBeenCalledTimes(1);
    await clearReplayCache();
    expect(mockClearReplayCache).toHaveBeenCalledTimes(1);
    await destroy();
    expect(mockDestroy).toHaveBeenCalledTimes(1);
  });
});

describe('ble-lite broadcast and scan controls', () => {
  it('broadcasts valid payloads and stops broadcasting', async () => {
    const payload = encodeUtf8('hi!');
    mockStartBroadcast.mockResolvedValueOnce({
      broadcastId: 'bc-42',
      frameCount: 1,
      mode: 'single-frame',
    });

    const handle = await startBroadcast(payload, { repeatCount: 5 });
    expect(handle).toStrictEqual({ broadcastId: 'bc-42', frameCount: 1, mode: 'single-frame' });
    expect(mockStartBroadcast).toHaveBeenCalledWith(encodeBase64(payload), {
      frameIntervalMs: 150,
      repeatCount: 5,
      ttlMs: 30_000,
      txPowerLevel: 'medium',
      preferMultiFrame: false,
    });
    await stopBroadcast();
    expect(mockStopBroadcast).toHaveBeenCalledTimes(1);
  });

  it('rejects oversized payloads before calling native startBroadcast', async () => {
    const oversized = new Uint8Array(MAX_MESSAGE_BYTES + 1);
    await expect(startBroadcast(oversized)).rejects.toThrow(BleLiteError);
    expect(mockStartBroadcast).not.toHaveBeenCalled();
  });

  it('starts and stops scanning with normalized options', async () => {
    await startScanning({ scanMode: 'balanced' });
    expect(mockStartScanning).toHaveBeenCalledWith({ scanMode: 'balanced' });
    await stopScanning();
    expect(mockStopScanning).toHaveBeenCalledTimes(1);
  });
});

describe('ble-lite event subscriptions', () => {
  it('decodes and delivers onMessageReceived events until unsubscribed', () => {
    const onMsg = jest.fn();
    const subMsg = onMessageReceived((message) => {
      onMsg(message);
    });
    const payload = encodeUtf8('secure hello');
    const event = {
      payloadBase64: encodeBase64(payload),
      senderId: '01020304',
      sequence: 7,
      rssi: -54,
      receivedAt: 1_700_000_000_000,
      mode: 'multi-frame',
      frameCount: 4,
    };
    mockOnMessageReceivedEmitter.emit(event);
    expect(onMsg).toHaveBeenCalledWith({
      payload,
      senderId: '01020304',
      sequence: 7,
      rssi: -54,
      receivedAt: 1_700_000_000_000,
      mode: 'multi-frame',
      frameCount: 4,
    });
    subMsg.remove();
    mockOnMessageReceivedEmitter.emit(event);
    expect(onMsg).toHaveBeenCalledTimes(1);
  });

  it('delivers bluetooth state and protocol error events', () => {
    const onBt = jest.fn();
    const onErr = jest.fn();
    const subBt = onBluetoothStateChanged((state) => {
      onBt(state);
    });
    const subErr = onError((event) => {
      onErr(event);
    });
    mockOnBluetoothStateChangedEmitter.emit({ state: 'unauthorized' });
    mockOnErrorEmitter.emit({ code: 'SCAN_FAILED', message: 'error 2' });
    expect(onBt).toHaveBeenCalledWith('unauthorized');
    expect(onErr).toHaveBeenCalledWith({ code: 'SCAN_FAILED', message: 'error 2' });
    subBt.remove();
    subErr.remove();
  });
});

describe('ble-lite broadcast state events', () => {
  it('delivers broadcast state change events', () => {
    const onBc = jest.fn();
    const subBc = onBroadcastStateChanged((event) => {
      onBc(event);
    });
    mockOnBroadcastStateChangedEmitter.emit({
      broadcastId: 'bc-1',
      state: 'completed',
      errorCode: null,
      errorMessage: null,
    });
    expect(onBc).toHaveBeenCalledWith({
      broadcastId: 'bc-1',
      state: 'completed',
      errorCode: null,
      errorMessage: null,
    });
    subBc.remove();
  });

  it('re-exports protocol constants and encoding helpers', () => {
    expect({
      DEFAULT_FRAME_INTERVAL_MS,
      DEFAULT_REASSEMBLY_TIMEOUT_MS,
      DEFAULT_REPEAT_COUNT,
      DEFAULT_REPLAY_WINDOW_SIZE,
      DEFAULT_SERVICE_UUID,
      DEFAULT_TTL_MS,
      SINGLE_FRAME_MAX_PAYLOAD_BYTES,
    }).toStrictEqual({
      DEFAULT_FRAME_INTERVAL_MS: 150,
      DEFAULT_REASSEMBLY_TIMEOUT_MS: 15_000,
      DEFAULT_REPEAT_COUNT: 3,
      DEFAULT_REPLAY_WINDOW_SIZE: 64,
      DEFAULT_SERVICE_UUID: 'B1E1',
      DEFAULT_TTL_MS: 30_000,
      SINGLE_FRAME_MAX_PAYLOAD_BYTES: 3,
    });
    const encoded = encodeBase64(encodeUtf8('ok'));
    expect(decodeUtf8(decodeBase64(encoded))).toBe('ok');
  });
});
