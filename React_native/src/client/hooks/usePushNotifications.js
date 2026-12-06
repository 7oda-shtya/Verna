import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { registerPushTokenRequest } from '../../api/devices.api';
import { isDriverFeedSubscribed } from '../../driver/services/driverTripAlerts';

let handledNotificationResponseIdentifier;

Notifications.setNotificationHandler({
  handleNotification: async notification => {
    const data = notification?.request?.content?.data;
    const suppressRidePush = data?.type === 'NEW_RIDE_REQUEST'
      && AppState.currentState === 'active'
      && isDriverFeedSubscribed();
    return {
      shouldShowBanner: !suppressRidePush,
      shouldShowList: !suppressRidePush,
      shouldPlaySound: !suppressRidePush,
      shouldSetBadge: false,
    };
  },
});

export default function usePushNotifications(enabled, onNotification) {
  useEffect(() => {
    if (!enabled || !Device.isDevice) return;
    let tokenSubscription;
    let receivedSubscription;
    let responseSubscription;
    let cancelled = false;
    const notify = (notification, fromTap = false) => onNotification?.(notification?.request?.content?.data || {}, fromTap);
    const notifyResponse = response => {
      if (!onNotification) return;
      const identifier = response?.notification?.request?.identifier;
      if (identifier && identifier === handledNotificationResponseIdentifier) return;
      if (identifier) handledNotificationResponseIdentifier = identifier;
      notify(response.notification, true);
    };

    const register = async () => {
      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('default', {
          name: 'Default',
          importance: Notifications.AndroidImportance.HIGH,
        });
        if (cancelled) return;
        await Notifications.setNotificationChannelAsync('ride-requests', {
          name: 'Ride requests',
          importance: Notifications.AndroidImportance.MAX,
          vibrationPattern: [0, 300, 180, 300, 180, 500],
          sound: 'default',
          lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
        });
        if (cancelled) return;
      }
      const current = await Notifications.getPermissionsAsync();
      if (cancelled) return;
      const permission = current.status === 'granted' ? current : await Notifications.requestPermissionsAsync();
      if (cancelled) return;
      if (permission.status !== 'granted') return;
      const projectId = Constants.expoConfig?.extra?.eas?.projectId;
      const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
      if (cancelled) return;
      await registerPushTokenRequest(token);
      if (cancelled) return;
      tokenSubscription = Notifications.addPushTokenListener(next => {
        registerPushTokenRequest(next.data).catch(error => console.warn('Failed to register updated push token:', error));
      });
      receivedSubscription = Notifications.addNotificationReceivedListener(notification => notify(notification, false));
      responseSubscription = Notifications.addNotificationResponseReceivedListener(notifyResponse);
      const lastResponse = await Notifications.getLastNotificationResponseAsync();
      if (cancelled) return;
      if (lastResponse) notifyResponse(lastResponse);
    };
    register().catch(error => console.warn('Failed to register push notifications:', error));
    return () => {
      cancelled = true;
      tokenSubscription?.remove();
      receivedSubscription?.remove();
      responseSubscription?.remove();
    };
  }, [enabled, onNotification]);
}
