import { Alert } from 'react-native';
import { useCallback, useEffect, useRef } from 'react';
import { useNavigation } from '@react-navigation/native';
import { useDispatch, useSelector } from 'react-redux';
import client from '../../api/client';
import { clearCurrentTrip, hydrateCurrentTrip } from '../../redux/slices/client/tripSlice';
import { on } from '../services/socket.service';
import usePushNotifications from '../hooks/usePushNotifications';

export default function ClientPushNotificationListener() {
  const dispatch = useDispatch();
  const navigation = useNavigation<any>();
  const currentTripId = useSelector((state: any) => state.trip?.currentTrip?.id);
  const activeStatusEvents = useRef(new Map<string, number>());
  const refreshTripFromEvent = useCallback(async (data: Record<string, unknown>, fromTap = false) => {
    const tripId = data?.tripId;
    const status = data?.status;
    if (typeof tripId !== 'string' || !['STARTED', 'COMPLETED', 'CANCELLED_BY_DRIVER'].includes(String(status))) return;
    if (currentTripId && currentTripId !== tripId) return;
    const eventKey = `${tripId}:${status}`;
    const lastHandledAt = activeStatusEvents.current.get(eventKey) || 0;
    if (Date.now() - lastHandledAt < 5000) return;

    try {
      const response = await client.get(`/client/trips/${tripId}`);
      const trip = response.data?.data;
      if (!trip) return;
      dispatch(hydrateCurrentTrip(trip));
      activeStatusEvents.current.set(eventKey, Date.now());

      if (status === 'CANCELLED_BY_DRIVER') {
        Alert.alert('تم إلغاء الرحلة', 'ألغى السائق الرحلة، ويمكنك متابعة طلبك من جديد.', [
          { text: 'حسنًا', onPress: () => navigation.navigate('ClientTabs', { screen: 'Home' }) },
        ]);
      } else if (fromTap) {
        navigation.navigate('TripTracking', { trip });
      }
    } catch (error: any) {
      console.warn('تعذر تحديث حالة الرحلة:', error.response?.data?.message || error.message);
    }
  }, [currentTripId, dispatch, navigation]);

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    let cancelled = false;
    on('trip:status', (data: Record<string, unknown>) => {
      refreshTripFromEvent(data);
    }).then(unsubscribeSocket => {
      if (cancelled) unsubscribeSocket();
      else unsubscribe = unsubscribeSocket;
    }).catch(error => console.warn('تعذر الاستماع لتحديثات الرحلة:', error.message));
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [refreshTripFromEvent]);

  const onNotification = useCallback((data: Record<string, unknown>, fromTap: boolean) => {
    if (data?.type === 'TRIP_STATUS' && data.status === 'CANCELLED' && typeof data.tripId === 'string' && currentTripId === data.tripId) {
      dispatch(clearCurrentTrip());
      return;
    }
    if (data?.type === 'TRIP_STATUS') {
      refreshTripFromEvent(data, fromTap);
      return;
    }
    if (data?.type === 'TRIP_EXPIRING_SOON' && typeof data.tripId === 'string' && fromTap) {
      navigation.navigate('RequestTrip', { editTripId: data.tripId, fromExpiryPush: true });
      return;
    }
    if (data?.type === 'NEW_OFFER' && typeof data.tripId === 'string') {
      navigation.navigate('Offers', { tripId: data.tripId });
    }
  }, [currentTripId, dispatch, navigation, refreshTripFromEvent]);
  usePushNotifications(true, onNotification);
  return null;
}
