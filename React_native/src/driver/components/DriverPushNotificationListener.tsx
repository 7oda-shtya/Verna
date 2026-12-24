import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useDispatch, useSelector } from 'react-redux';
import usePushNotifications from '../../client/hooks/usePushNotifications';
import { fetchActiveTrip, fetchAvailableTrips, setActiveTrip, updateOffer } from '../../redux/slices/driver/tripSlice';
import { on } from '../../client/services/socket.service';
import { isDriverFeedSubscribed, markTripPushReceived } from '../services/driverTripAlerts';
import { fetchUnreadChatCount, setUnreadCount } from '../../redux/slices/chatSlice';
import { navigateForNotification } from '../../notifications/notificationRouting';
import { navigateWhenReady, navigationRef } from '../../navigation/navigationRef';

export default function DriverPushNotificationListener() {
	const dispatch = useDispatch();
	const navigation = useNavigation<any>();
	const accountStatus = useSelector((state: any) => state.auth.accountStatus);
	const isOnline = useSelector((state: any) => state.auth?.isOnline);
	const completedEvents = useRef(new Map<string, number>());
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
			on('trip:status', (payload: any) => {
				if (payload?.status === 'COMPLETED' && typeof payload.tripId === 'string') {
					const lastHandledAt = completedEvents.current.get(payload.tripId) || 0;
					const currentName = (navigationRef.getCurrentRoute() as { name?: string } | undefined)?.name;
					if (currentName === 'ActiveTrip' || currentName === 'TripRating') {
						// the screen routes itself
					} else if (Date.now() - lastHandledAt >= 5000) {
						completedEvents.current.set(payload.tripId, Date.now());
						navigateWhenReady('TripRating', { tripId: payload.tripId });
					}
				}
				(dispatch as any)(fetchActiveTrip());
			}),
			on('chat:message', () => (dispatch as any)(fetchUnreadChatCount())),
			on('chat:unread', (payload: any) => {
				if (Number.isFinite(Number(payload?.count))) {
					dispatch(setUnreadCount(Number(payload.count)));
				} else {
					(dispatch as any)(fetchUnreadChatCount());
				}
			}),
		]).then(fns => { if (cancelled) fns.forEach(fn => fn()); else unsubscribers = fns; });
		return () => { cancelled = true; unsubscribers.forEach(fn => fn()); };
	}, [dispatch, navigation]);

	const onNotification = useCallback((data: Record<string, unknown>, fromTap: boolean) => {
		if (data?.type === 'CHAT_MESSAGE') (dispatch as any)(fetchUnreadChatCount());
		if (data?.type === 'NEW_RIDE_REQUEST' && isOnline) {
			const liveFeedHandlesAlert = AppState.currentState === 'active' && isDriverFeedSubscribed();
			if (typeof data.tripId === 'string' && !liveFeedHandlesAlert) markTripPushReceived(data.tripId);
			if (!['PENDING', 'REJECTED'].includes(accountStatus)) (dispatch as any)(fetchAvailableTrips());
		} else if (data?.type === 'TRIP_STATUS') {
			(dispatch as any)(fetchActiveTrip());
		} else if (data?.type === 'OFFER_ACCEPTED' && typeof data.tripId === 'string') {
			dispatch(setActiveTrip({ id: data.tripId, status: 'BOOKED' }));
		}
		if (fromTap) navigateForNotification(data, 'DRIVER');
	}, [accountStatus, dispatch, isOnline]);

	usePushNotifications(true, onNotification);
	return null;
}
