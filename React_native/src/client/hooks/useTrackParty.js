import { useEffect, useState } from 'react';
import { emit, on } from '../services/socket.service';

export default function useTrackParty(tripId, active = true) {
  const [partyLocation, setPartyLocation] = useState(null);
  const [partyLocations, setPartyLocations] = useState({});
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!tripId || !active) return undefined;
    let unsubscribers = [];
    let cancelled = false;

    const subscribe = async () => {
      try {
        const joinTrip = () => emit('trip:join', tripId, response => {
          if (!response?.success && !cancelled) setError(response?.message || 'Could not join trip');
        }).catch(socketError => { if (!cancelled) setError(socketError.message); });
        const subscriptions = await Promise.all([
          on('connect', joinTrip),
          on('location:update', location => {
            if (location.tripId === tripId && !cancelled) {
              setPartyLocation(location);
              if (location.userId) setPartyLocations(current => ({ ...current, [location.userId]: location }));
            }
          }),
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
  }, [tripId, active]);

  return { partyLocation, partyLocations, error };
}
