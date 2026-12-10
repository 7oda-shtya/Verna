import client from './client';

export const getAvailableTripsRequest = () => client.get('/driver/trips');

export const getActiveTripRequest = () => client.get('/driver/trips/active');
export const getMyOffersRequest = () => client.get('/driver/offers');

export const toggleDriverStatusRequest = isOnline => client.patch('/driver/auth/status', { isOnline });

export const getDriverHistoryRequest = cursor => client.get('/driver/trips/history', { params: cursor ? { cursor } : {} });

export const getDriverEarningsRequest = () => client.get('/driver/earnings');

export const makeOfferRequest = (tripId, offer) => client.post(`/driver/trips/${tripId}/offer`, offer);

export const cancelOfferRequest = offerId => client.patch(`/driver/offers/${offerId}/cancel`);

export const respondToOfferRequest = (offerId, accept) => client.patch(`/driver/offers/${offerId}/respond`, { accept });

export const endTripRequest = (tripId, resolution) => client.patch(`/driver/trips/${tripId}/end`, resolution ? { resolution } : {});

export const startTripRequest = tripId => client.patch(`/driver/trips/${tripId}/start`);

export const cancelBookedTripRequest = tripId => client.patch(`/driver/trips/${tripId}/cancel`);

export const updateKycRequest = formData => client.put('/driver/auth/kyc', formData, {
  headers: { 'Content-Type': 'multipart/form-data' },
});
