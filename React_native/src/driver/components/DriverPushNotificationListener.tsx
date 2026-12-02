import { useCallback, useEffect } from 'react';
import { AppState } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useDispatch, useSelector } from 'react-redux';
import usePushNotifications from '../../client/hooks/usePushNotifications';
import { fetchActiveTrip, fetchAvailableTrips, setActiveTrip, updateOffer } from '../../redux/slices/driver/tripSlice';
import { on } from '../../client/services/socket.service';
import { isDriverFeedSubscribed, markTripPushReceived } from '../services/driverTripAlerts';

export default function DriverPushNotificationListener() {
  const dispatch = useDispatch();
  const navigation = useNavigation<any>();
  const accountStatus = useSelector((state: any) => state.auth.accountStatus);
  useEffect(() => {
    let unsubscribers: (() => void)[] = [];
    let cancelled = false;
    Promise.all([
      on('offer:accepted', (payload: any) => {
        if (typeof payload?.tripId !== 'string') return;
        if (payload.offerId) dispatch(updateOffer({ id: payload.offerId, status: 'ACCEPTED' }));
        dispatch(setActiveTrip({ id: payload.tripId, status: 'BOOKED' }));
        (dispatch as any)(fetchActiveTrip());
        navigation.navigate('ActiveTrip');
      }),
      on('offer:closed', (payload: any) => {
        if (typeof payload?.offerId === 'string') {
          dispatch(updateOffer({ id: payload.offerId, status: payload.status || 'CANCELLED' }));
        }
      }),
      on('offer:counter', (payload: any) => {
        if (typeof payload?.offerId === 'string' && Number.isInteger(payload.counterPrice)) {
          dispatch(updateOffer({ id: payload.offerId, counterPrice: payload.counterPrice }));
        }
      }),
      on('trip:status', () => {
        (dispatch as any)(fetchActiveTrip());
      }),
    ]).then(fns => { if (cancelled) fns.forEach(fn => fn()); else unsubscribers = fns; });
    return () => { cancelled = true; unsubscribers.forEach(fn => fn()); };
  }, [dispatch, navigation]);

  const onNotification = useCallback((data: Record<string, unknown>, fromTap: boolean) => {
    if (data?.type === 'NEW_RIDE_REQUEST') {
      const liveFeedHandlesAlert = AppState.currentState === 'active' && isDriverFeedSubscribed();
      if (typeof data.tripId === 'string' && !liveFeedHandlesAlert) markTripPushReceived(data.tripId);
      if (!['PENDING', 'REJECTED'].includes(accountStatus)) (dispatch as any)(fetchAvailableTrips());
      return;
    }
    if (data?.type === 'TRIP_STATUS') {
      (dispatch as any)(fetchActiveTrip());
      return;
    }
    if (data?.type === 'OFFER_COUNTER' && typeof data.tripId === 'string' && fromTap) {
      navigation.navigate('DriverTabs', { screen: 'MyOffers' });
      return;
    }
    if (data?.type === 'BOOKED_TRIP_REMINDER' && typeof data.tripId === 'string' && fromTap) {
      navigation.navigate('ActiveTrip');
      return;
    }
    if (data?.type !== 'OFFER_ACCEPTED' || typeof data.tripId !== 'string') return;
    dispatch(setActiveTrip({ id: data.tripId, status: 'BOOKED' }));
    navigation.navigate('ActiveTrip');
  }, [accountStatus, dispatch, navigation]);
  usePushNotifications(true, onNotification);
  return null;
}
