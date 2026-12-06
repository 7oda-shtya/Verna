import { Alert } from 'react-native';
import { useCallback, useEffect, useRef } from 'react';
import { useNavigation } from '@react-navigation/native';
import { useDispatch, useSelector } from 'react-redux';
import client from '../../api/client';
import { clearCurrentTrip, hydrateCurrentTrip } from '../../redux/slices/client/tripSlice';
import { on } from '../services/socket.service';
import usePushNotifications from '../hooks/usePushNotifications';
import { fetchUnreadChatCount, setUnreadCount } from '../../redux/slices/chatSlice';
import { navigateForNotification } from '../../notifications/notificationRouting';
import { navigateWhenReady } from '../../navigation/navigationRef';

export default function ClientPushNotificationListener() {
  const dispatch = useDispatch();
  const navigation = useNavigation<any>();
  const currentTripId = useSelector((state: any) => state.trip?.currentTrip?.id);
  const activeStatusEvents = useRef(new Map<string, number>());
  const refreshTripFromEvent = useCallback(async (data: Record<string, unknown>) => {
    const tripId = data?.tripId;
    const status = data?.status;
    if (typeof tripId !== 'string' || !['STARTED', 'COMPLETED', 'CANCELLED_BY_DRIVER'].includes(String(status))) return;
    if (currentTripId && currentTripId !== tripId) return;
    const eventKey = `${tripId}:${status}`;
    const lastHandledAt = activeStatusEvents.current.get(eventKey) || 0;
    if (Date.now() - lastHandledAt < 5000) return;
    activeStatusEvents.current.set(eventKey, Date.now());
    if (status === 'COMPLETED') navigateWhenReady('TripRating', { tripId });

    try {
      const response = await client.get(`/client/trips/${tripId}`);
      const trip = response.data?.data;
      if (!trip) return;
      dispatch(hydrateCurrentTrip(trip));
      if (status === 'CANCELLED_BY_DRIVER') {
        Alert.alert('تم إلغاء الرحلة', 'ألغى السائق الرحلة، ويمكنك متابعة طلبك من جديد.', [
          { text: 'حسنًا', onPress: () => navigation.navigate('ClientTabs', { screen: 'Home' }) },
        ]);
      }
    } catch (error: any) {
      console.warn('تعذر تحديث حالة الرحلة:', error.response?.data?.message || error.message);
    }
  }, [currentTripId, dispatch, navigation]);

  useEffect(() => {
    let unsubscribers: (() => void)[] = [];
    let cancelled = false;
    Promise.all([
      on('trip:status', (data: Record<string, unknown>) => refreshTripFromEvent(data)),
      on('chat:message', () => (dispatch as any)(fetchUnreadChatCount())),
      on('chat:unread', (payload: any) => {
        if (Number.isFinite(Number(payload?.count))) {
          dispatch(setUnreadCount(Number(payload.count)));
        } else {
          (dispatch as any)(fetchUnreadChatCount());
        }
      }),
    ]).then(cleanups => {
      if (cancelled) cleanups.forEach(cleanup => cleanup());
      else unsubscribers = cleanups;
    }).catch(error => console.warn('تعذر الاستماع لتحديثات الرحلة:', error.message));
    return () => {
      cancelled = true;
      unsubscribers.forEach(unsubscribe => unsubscribe());
    };
  }, [dispatch, refreshTripFromEvent]);

  const onNotification = useCallback((data: Record<string, unknown>, fromTap: boolean) => {
    if (data?.type === 'CHAT_MESSAGE') (dispatch as any)(fetchUnreadChatCount());
    if (data?.type === 'TRIP_STATUS' && data.status === 'CANCELLED' && typeof data.tripId === 'string' && currentTripId === data.tripId) {
      dispatch(clearCurrentTrip());
    }
    if (data?.type === 'TRIP_STATUS') refreshTripFromEvent(data);
    if (fromTap) navigateForNotification(data, 'CLIENT');
  }, [currentTripId, dispatch, refreshTripFromEvent]);
  usePushNotifications(true, onNotification);
  return null;
}
