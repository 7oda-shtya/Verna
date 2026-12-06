import { useEffect, useState } from 'react';
import { emit, on } from '../services/socket.service';
import { getLatestTripLocation } from './useLiveLocation';

export default function useTrackParty(tripId, active = true, currentUserId = null) {
  const [partyLocation, setPartyLocation] = useState(null);
  const [partyLocations, setPartyLocations] = useState({});
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!tripId || !active) return undefined;
    let unsubscribers = [];
    let cancelled = false;

    const acceptPartyLocation = location => {
      if (!location || location.tripId !== tripId || cancelled) return;
      if (currentUserId && location.userId === currentUserId) return;
      setPartyLocation(location);
      if (location.userId) setPartyLocations(current => ({ ...current, [location.userId]: location }));
    };

    const subscribe = async () => {
      try {
        const joinTrip = () => emit('trip:join', tripId, response => {
          if (cancelled) return;
          if (!response?.success) {
            setError(response?.message || 'Could not join trip');
            return;
          }
          const latest = getLatestTripLocation(tripId);
          if (latest) emit('location:update', { tripId, lat: latest.lat, lng: latest.lng }).catch(() => {});
        }).catch(socketError => { if (!cancelled) setError(socketError.message); });
        const subscriptions = await Promise.all([
          on('connect', joinTrip),
          on('location:update', acceptPartyLocation),
          on('lastLocationByTrip', payload => acceptPartyLocation(payload?.location)),
        ]);
        if (cancelled) subscriptions.forEach(unsubscribe => unsubscribe());
        else {
          unsubscribers = subscriptions;
          joinTrip();
        }
      } catch (socketError) {
        if (!cancelled) setError(socketError.message);
      }
    };

    subscribe();
    return () => {
      cancelled = true;
      unsubscribers.forEach(unsubscribe => unsubscribe());
      emit('trip:leave', tripId).catch(() => {});
    };
  }, [tripId, active, currentUserId]);

  return { partyLocation, partyLocations, error };
}
