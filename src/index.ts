import NativeBleLite from './NativeBleLite';

/**
 * Checks whether Bluetooth Low Energy support is available on this device.
 */
export function isAvailable(): boolean {
  return NativeBleLite.isAvailable();
}

export type { Spec as BleLiteSpec } from './NativeBleLite';
