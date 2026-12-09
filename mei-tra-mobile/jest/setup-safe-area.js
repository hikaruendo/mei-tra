// アプリのSafeAreaProviderに対応するテスト用の画面領域。
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
