import { mockIsAvailable, type TurboModuleRegistry } from '../__mocks__/react-native';
import { isAvailable } from '../index';

describe('react-native-ble-lite', () => {
  it('registers the BleLite TurboModule via TurboModuleRegistry.getEnforcing', () => {
    jest.isolateModules(() => {
      const rn = jest.requireActual<{
        TurboModuleRegistry: typeof TurboModuleRegistry;
      }>('react-native');
      jest.requireActual('../index');
      expect(rn.TurboModuleRegistry.getEnforcing).toHaveBeenCalledWith('BleLite');
    });
  });

  it('delegates isAvailable() to the native TurboModule', () => {
    mockIsAvailable.mockReturnValueOnce(true);
    expect(isAvailable()).toBe(true);
    expect(mockIsAvailable).toHaveBeenCalledTimes(1);

    mockIsAvailable.mockReturnValueOnce(false);
    expect(isAvailable()).toBe(false);
    expect(mockIsAvailable).toHaveBeenCalledTimes(2);
  });
});
