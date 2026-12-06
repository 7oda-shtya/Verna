import { useSafeAreaInsets } from 'react-native-safe-area-context';

export const getTabBarSpace = safeAreaBottom => {
  const TAB_BAR_SPACE = 70 + safeAreaBottom + 22;
  return TAB_BAR_SPACE;
};

export function useTabBarSpace() {
  const { bottom } = useSafeAreaInsets();
  return getTabBarSpace(bottom);
}
