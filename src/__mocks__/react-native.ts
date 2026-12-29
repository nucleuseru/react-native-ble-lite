import type {
  NativeBluetoothStateEvent,
  NativeBroadcastOptions,
  NativeBroadcastResult,
  NativeBroadcastStateEvent,
  NativeChannelConfig,
  NativeProtocolErrorEvent,
  NativeScanOptions,
  NativeSecureMessageEvent,
} from '../NativeBleLite';

type Listener<T> = (event: T) => void;

function createMockEventEmitter<T>() {
  const listeners = new Set<Listener<T>>();
  const subscribe = jest.fn((listener: Listener<T>) => {
    listeners.add(listener);
    return {
      remove: jest.fn(() => {
        listeners.delete(listener);
      }),
    };
  });
  return {
    subscribe,
    emit(event: T) {
      for (const listener of listeners) {
        listener(event);
      }
    },
    clear() {
      listeners.clear();
    },
  };
}

export const mockIsAvailable = jest.fn<boolean, []>(() => false);
export const mockGetBluetoothState = jest.fn<Promise<string>, []>(() =>
  Promise.resolve('poweredOn'),
);
export const mockGenerateKey = jest.fn<Promise<string>, []>(() =>
  Promise.resolve('AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='),
);
export const mockConfigure = jest.fn<Promise<void>, [NativeChannelConfig]>(() => Promise.resolve());
export const mockRotateIdentity = jest.fn<Promise<string>, []>(() => Promise.resolve('DEADBEEF'));
export const mockClearReplayCache = jest.fn<Promise<void>, []>(() => Promise.resolve());
export const mockStartBroadcast = jest.fn<
  Promise<NativeBroadcastResult>,
  [string, NativeBroadcastOptions]
>(() =>
  Promise.resolve({
    broadcastId: 'bc-1',
    frameCount: 1,
    mode: 'single-frame',
  }),
);
export const mockStopBroadcast = jest.fn<Promise<void>, []>(() => Promise.resolve());
export const mockStartScanning = jest.fn<Promise<void>, [NativeScanOptions]>(() =>
  Promise.resolve(),
);
export const mockStopScanning = jest.fn<Promise<void>, []>(() => Promise.resolve());
export const mockDestroy = jest.fn<Promise<void>, []>(() => Promise.resolve());

export const mockOnMessageReceivedEmitter = createMockEventEmitter<NativeSecureMessageEvent>();
export const mockOnBluetoothStateChangedEmitter =
  createMockEventEmitter<NativeBluetoothStateEvent>();
export const mockOnBroadcastStateChangedEmitter =
  createMockEventEmitter<NativeBroadcastStateEvent>();
export const mockOnErrorEmitter = createMockEventEmitter<NativeProtocolErrorEvent>();

export const mockBleLiteModule = {
  isAvailable: mockIsAvailable,
  getBluetoothState: mockGetBluetoothState,
  generateKey: mockGenerateKey,
  configure: mockConfigure,
  rotateIdentity: mockRotateIdentity,
  clearReplayCache: mockClearReplayCache,
  startBroadcast: mockStartBroadcast,
  stopBroadcast: mockStopBroadcast,
  startScanning: mockStartScanning,
  stopScanning: mockStopScanning,
  destroy: mockDestroy,
  onMessageReceived: mockOnMessageReceivedEmitter.subscribe,
  onBluetoothStateChanged: mockOnBluetoothStateChangedEmitter.subscribe,
  onBroadcastStateChanged: mockOnBroadcastStateChangedEmitter.subscribe,
  onError: mockOnErrorEmitter.subscribe,
};

export const TurboModuleRegistry = {
  getEnforcing: jest.fn((name: string) => {
    if (name === 'BleLite') {
      return mockBleLiteModule;
    }
    throw new Error(`TurboModuleRegistry.getEnforcing(...): '${name}' could not be found.`);
  }),
};
