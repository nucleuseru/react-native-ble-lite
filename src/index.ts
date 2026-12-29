import { decodeBase64, encodeBase64, type ReadonlyBytes } from './encoding';
import NativeBleLite from './NativeBleLite';
import {
  BleLiteError,
  MAX_MESSAGE_BYTES,
  normalizeBroadcastOptions,
  normalizeChannelConfig,
  normalizeScanOptions,
  parseBluetoothState,
  parseBroadcastState,
  parseFramingMode,
  type BleSubscription,
  type BluetoothState,
  type BroadcastHandle,
  type BroadcastOptions,
  type BroadcastStateEvent,
  type ChannelConfig,
  type ProtocolErrorEvent,
  type ScanOptions,
  type SecureMessage,
} from './validation';

/**
 * Checks whether Bluetooth Low Energy hardware is available on this device.
 */
export function isAvailable(): boolean {
  return NativeBleLite.isAvailable();
}

/**
 * Returns the current Bluetooth adapter and authorization state.
 */
export async function getBluetoothState(): Promise<BluetoothState> {
  const state = await NativeBleLite.getBluetoothState();
  return parseBluetoothState(state);
}

/**
 * Generates a cryptographically secure 32-byte (256-bit) pre-shared key using native CSPRNG.
 */
export async function generateKey(): Promise<Uint8Array> {
  const keyBase64 = await NativeBleLite.generateKey();
  return decodeBase64(keyBase64);
}

/**
 * Configures (or reconfigures) the secure channel PSK, service UUID, and protocol parameters.
 */
export async function configure(config: ChannelConfig): Promise<void> {
  await NativeBleLite.configure(normalizeChannelConfig(config));
}

/**
 * Rotates the local ephemeral sender identity and resets outbound sequence counters.
 */
export function rotateIdentity(): Promise<string> {
  return NativeBleLite.rotateIdentity();
}

/**
 * Clears inbound anti-replay windows and incomplete multi-frame reassembly buffers.
 */
export async function clearReplayCache(): Promise<void> {
  await NativeBleLite.clearReplayCache();
}

/**
 * Encrypts, frames, and broadcasts a payload via connectionless BLE advertisements.
 */
export async function startBroadcast(
  payload: ReadonlyBytes,
  options?: BroadcastOptions,
): Promise<BroadcastHandle> {
  if (payload.byteLength > MAX_MESSAGE_BYTES) {
    throw new BleLiteError(
      'INVALID_PAYLOAD',
      `Payload exceeds maximum size of ${String(MAX_MESSAGE_BYTES)} bytes.`,
    );
  }

  const result = await NativeBleLite.startBroadcast(
    encodeBase64(payload),
    normalizeBroadcastOptions(options),
  );

  return {
    broadcastId: result.broadcastId,
    frameCount: result.frameCount,
    mode: parseFramingMode(result.mode),
  };
}

/**
 * Stops any active BLE advertisement broadcast.
 */
export async function stopBroadcast(): Promise<void> {
  await NativeBleLite.stopBroadcast();
}

/**
 * Starts scanning for encrypted BLE advertisements on the configured service UUID.
 */
export async function startScanning(options?: ScanOptions): Promise<void> {
  await NativeBleLite.startScanning(normalizeScanOptions(options));
}

/**
 * Stops BLE scanning and discards incomplete reassembly buffers.
 */
export async function stopScanning(): Promise<void> {
  await NativeBleLite.stopScanning();
}

/**
 * Stops advertising and scanning, zeroizes in-memory keys, and releases native BLE resources.
 */
export async function destroy(): Promise<void> {
  await NativeBleLite.destroy();
}

/**
 * Subscribes to authenticated, decrypted, non-replayed BLE messages.
 */
export function onMessageReceived(listener: (message: SecureMessage) => void): BleSubscription {
  return NativeBleLite.onMessageReceived((event) => {
    listener({
      payload: decodeBase64(event.payloadBase64),
      senderId: event.senderId,
      sequence: event.sequence,
      rssi: event.rssi,
      receivedAt: event.receivedAt,
      mode: parseFramingMode(event.mode),
      frameCount: event.frameCount,
    });
  });
}

/**
 * Subscribes to Bluetooth adapter and authorization state changes.
 */
export function onBluetoothStateChanged(
  listener: (state: BluetoothState) => void,
): BleSubscription {
  return NativeBleLite.onBluetoothStateChanged((event) => {
    listener(parseBluetoothState(event.state));
  });
}

/**
 * Subscribes to broadcast lifecycle transitions (`started`, `completed`, `stopped`, `error`).
 */
export function onBroadcastStateChanged(
  listener: (event: BroadcastStateEvent) => void,
): BleSubscription {
  return NativeBleLite.onBroadcastStateChanged((event) => {
    listener({
      broadcastId: event.broadcastId,
      state: parseBroadcastState(event.state),
      errorCode: event.errorCode,
      errorMessage: event.errorMessage,
    });
  });
}

/**
 * Subscribes to non-fatal native scan or advertise errors.
 */
export function onError(listener: (event: ProtocolErrorEvent) => void): BleSubscription {
  return NativeBleLite.onError((event) => {
    listener({
      code: event.code,
      message: event.message,
    });
  });
}

export { decodeBase64, decodeUtf8, encodeBase64, encodeUtf8, type ReadonlyBytes } from './encoding';
export type { Spec as BleLiteSpec } from './NativeBleLite';
export {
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
  type BleLiteErrorCode,
  type BleSubscription,
  type BluetoothState,
  type BroadcastHandle,
  type BroadcastOptions,
  type BroadcastState,
  type BroadcastStateEvent,
  type ChannelConfig,
  type FramingMode,
  type ProtocolErrorEvent,
  type ScanMode,
  type ScanOptions,
  type SecureMessage,
  type TxPowerLevel,
} from './validation';
