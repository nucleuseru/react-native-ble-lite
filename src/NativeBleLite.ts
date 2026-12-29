import { TurboModuleRegistry, type TurboModule } from 'react-native';

export interface Spec extends TurboModule {
  /**
   * Returns whether Bluetooth Low Energy support is available on this device.
   */
  isAvailable(): boolean;
}

export default TurboModuleRegistry.getEnforcing<Spec>('BleLite');
