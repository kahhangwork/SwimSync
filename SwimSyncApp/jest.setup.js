jest.mock("react-native-safe-area-context", () => {
  const { useContext } = jest.requireActual("react");
  const actual = jest.requireActual("react-native-safe-area-context");
  const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };
  return { ...actual, useSafeAreaInsets: () => useContext(actual.SafeAreaInsetsContext) ?? NO_INSETS };
});
