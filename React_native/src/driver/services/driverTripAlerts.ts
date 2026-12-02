const recentPushTrips = new Map<string, number>();
let driverFeedSubscribed = false;

export function setDriverFeedSubscribed(subscribed: boolean) {
  driverFeedSubscribed = subscribed;
}

export function isDriverFeedSubscribed() {
  return driverFeedSubscribed;
}

export function markTripPushReceived(tripId: string, now = Date.now()) {
  for (const [id, receivedAt] of recentPushTrips) {
    if (now - receivedAt > 10_000) recentPushTrips.delete(id);
  }
  recentPushTrips.set(tripId, now);
}

export function wasTripPushReceivedRecently(tripId: string, now = Date.now()) {
  const receivedAt = recentPushTrips.get(tripId);
  if (receivedAt === undefined) return false;
  if (now - receivedAt > 10_000) {
    recentPushTrips.delete(tripId);
    return false;
  }
  return true;
}
