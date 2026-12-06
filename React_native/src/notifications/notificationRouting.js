import client from '../api/client';
import { navigateWhenReady } from '../navigation/navigationRef';

const asString = value => typeof value === 'string' ? value : null;
export function getNotificationRoute(notification = {}, role = 'CLIENT') {
  const data = notification.data && typeof notification.data === 'object'
    ? notification.data
    : notification;
  const type = asString(notification.type) || asString(data.type);
  const tripId = asString(data.tripId);
  const normalizedRole = String(role).toUpperCase();

  if (type === 'CHAT_MESSAGE' && tripId) return { name: 'TripChat', params: { tripId } };
  if (type === 'TRIP_STATUS' && tripId) {
    const status = String(data.status || '').toUpperCase();
    if (status === 'COMPLETED') return { name: 'TripRating', params: { tripId, mode: 'rating' } };
    if (normalizedRole === 'DRIVER') {
      if (status.includes('CANCELLED')) return { name: 'DriverTabs', params: { screen: 'Home' } };
      return { name: 'ActiveTrip', params: { tripId } };
    }
    if (['BOOKED', 'STARTED'].includes(status)) return { name: 'TripTracking', params: { tripId } };
    return { name: 'ClientTabs', params: { screen: 'Home' } };
  }
  if (type === 'TRIP_EXPIRING_SOON' && tripId && normalizedRole !== 'DRIVER') {
    return { name: 'RequestTrip', params: { editTripId: tripId, fromExpiryPush: true } };
  }
  if (type === 'NEW_OFFER' && tripId && normalizedRole !== 'DRIVER') {
    return { name: 'Offers', params: { tripId } };
  }
  if (type === 'NEW_RIDE_REQUEST' && normalizedRole === 'DRIVER') {
    return { name: 'DriverTabs', params: { screen: 'Home' } };
  }
  if (type === 'OFFER_COUNTER' && normalizedRole === 'DRIVER') {
    return { name: 'DriverTabs', params: { screen: 'MyOffers' } };
  }
  if (type === 'BOOKED_TRIP_REMINDER' && tripId && normalizedRole === 'DRIVER') {
    return { name: 'ActiveTrip', params: { tripId } };
  }
  if (type === 'OFFER_ACCEPTED' && tripId && normalizedRole === 'DRIVER') {
    return { name: 'ActiveTrip', params: { tripId } };
  }
  if (['OFFER_ACCEPTED', 'BOOKED_TRIP_REMINDER'].includes(type) && tripId && normalizedRole !== 'DRIVER') {
    return { name: 'TripTracking', params: { tripId } };
  }
  if (type === 'WALLET_REQUEST') return { name: 'WalletRequests', params: {} };
  if (type === 'ACCOUNT_REVIEW' && normalizedRole === 'DRIVER') return { name: 'KycUpload', params: {} };
  if (['COUPON', 'WARNING', 'PENALTY'].includes(type)) {
    return {
      name: normalizedRole === 'DRIVER' ? 'DriverTabs' : 'ClientTabs',
      params: { screen: 'Profile' },
    };
  }
  return {
    name: normalizedRole === 'DRIVER' ? 'DriverTabs' : 'ClientTabs',
    params: { screen: 'Notifications' },
  };
}

async function loadTripForRoute(tripId, role) {
  try {
    if (String(role).toUpperCase() === 'DRIVER') {
      const response = await client.get('/driver/trips/history');
      return (response.data?.data || []).find(trip => trip.id === tripId) || null;
    }
    const response = await client.get(`/client/trips/${tripId}`);
    return response.data?.data || null;
  } catch {
    return null;
  }
}

export async function navigateForNotification(notification, role) {
  const route = getNotificationRoute(notification, role);
  if (!route) return false;
  if (['TripRating', 'TripTracking'].includes(route.name)) {
    const data = notification.data && typeof notification.data === 'object' ? notification.data : notification;
    const trip = data.trip || await loadTripForRoute(route.params.tripId, role);
    if (trip) route.params = { ...route.params, trip };
    else if (route.name === 'TripRating') route.params = { trip: { id: route.params.tripId }, mode: 'rating' };
    else route.params = { ...route.params, trip: { id: route.params.tripId } };
  }
  navigateWhenReady(route.name, route.params);
  return true;
}
