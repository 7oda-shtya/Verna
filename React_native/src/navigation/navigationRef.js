import { createNavigationContainerRef } from '@react-navigation/native';

export const navigationRef = createNavigationContainerRef();

let pendingRoute = null;

export function navigateWhenReady(routeName, params) {
  if (navigationRef.isReady()) {
    navigationRef.navigate(routeName, params);
    return;
  }
  pendingRoute = { routeName, params };
}

export function flushPendingNavigation() {
  if (!pendingRoute || !navigationRef.isReady()) return;
  const { routeName, params } = pendingRoute;
  pendingRoute = null;
  navigationRef.navigate(routeName, params);
}
