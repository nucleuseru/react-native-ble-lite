export const mockIsAvailable = jest.fn<boolean, []>(() => false);

export const mockBleLiteModule = {
  isAvailable: mockIsAvailable,
};

export const TurboModuleRegistry = {
  getEnforcing: jest.fn((name: string) => {
    if (name === 'BleLite') {
      return mockBleLiteModule;
    }
    throw new Error(`TurboModuleRegistry.getEnforcing(...): '${name}' could not be found.`);
  }),
};
