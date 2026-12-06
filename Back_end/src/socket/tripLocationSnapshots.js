const lastLocationByTrip = new Map();
const TERMINAL_TRIP_STATUSES = ['COMPLETED', 'CANCELLED', 'CANCELLED_BY_DRIVER', 'CANCELLED_BY_CLIENT'];
export const LOCATION_SNAPSHOT_TTL_MS = 10 * 60 * 1000;

function isValidLocation(location, now) {
  if (!location || !Number.isFinite(location.lat) || !Number.isFinite(location.lng) || typeof location.role !== 'string') return false;
  const timestamp = new Date(location.timestamp).getTime();
  return Number.isFinite(timestamp) && timestamp <= now && now - timestamp <= LOCATION_SNAPSHOT_TTL_MS;
}

function removeExpiredLocations(now = Date.now()) {
  for (const [tripId, locationsByUserId] of lastLocationByTrip) {
    for (const [userId, location] of locationsByUserId) {
      if (!isValidLocation(location, now)) locationsByUserId.delete(userId);
    }
    if (!locationsByUserId.size) lastLocationByTrip.delete(tripId);
  }
}

export function storeTripLocationSnapshot(tripId, userId, location, now = Date.now()) {
  removeExpiredLocations(now);
  if (!tripId || !userId || !isValidLocation(location, now)) return null;
  if (!lastLocationByTrip.has(tripId)) lastLocationByTrip.set(tripId, new Map());
  const snapshot = {
    lat: location.lat,
    lng: location.lng,
    role: location.role,
    timestamp: location.timestamp,
  };
  lastLocationByTrip.get(tripId).set(userId, snapshot);
  return snapshot;
}

export function getTripLocationSnapshot(tripId, userId, now = Date.now()) {
  removeExpiredLocations(now);
  const locationsByUserId = lastLocationByTrip.get(tripId);
  if (!locationsByUserId) return null;
  if (userId) return locationsByUserId.get(userId) ?? null;
  return [...locationsByUserId.values()]
    .sort((left, right) => new Date(right.timestamp) - new Date(left.timestamp))[0] ?? null;
}

export function clearTripLocationSnapshot(tripId) {
  lastLocationByTrip.delete(tripId);
}

export async function clearTerminalTripLocationSnapshots(prisma) {
  removeExpiredLocations();
  const tripIds = [...lastLocationByTrip.keys()];
  if (!tripIds.length) return;
  const endedTrips = await prisma.trip.findMany({
    where: { id: { in: tripIds }, status: { in: TERMINAL_TRIP_STATUSES } },
    select: { id: true },
  });
  endedTrips.forEach(({ id }) => clearTripLocationSnapshot(id));
}
