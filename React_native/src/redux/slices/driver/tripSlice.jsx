import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { cancelOfferRequest, getActiveTripRequest, getAvailableTripsRequest, getMyOffersRequest, makeOfferRequest } from '../../../api/driver.api';

const getError = error => error.response?.data?.message || 'تعذر إتمام العملية، حاول مرة أخرى';

export const fetchAvailableTrips = createAsyncThunk('driverTrip/fetchAvailableTrips', async (_, { rejectWithValue }) => {
  try { return (await getAvailableTripsRequest()).data.data || []; }
  catch (error) { return rejectWithValue(getError(error)); }
});

export const fetchActiveTrip = createAsyncThunk('driverTrip/fetchActiveTrip', async (_, { rejectWithValue }) => {
  try { return (await getActiveTripRequest()).data.data || null; }
  catch (error) { return rejectWithValue(getError(error)); }
});

export const fetchMyOffers = createAsyncThunk('driverTrip/fetchMyOffers', async (_, { rejectWithValue }) => {
  try { return (await getMyOffersRequest()).data.data || []; }
  catch (error) { return rejectWithValue(getError(error)); }
});

/** @type {import('@reduxjs/toolkit').AsyncThunk<any, { tripId: string, price: number, timeToReach: string }, { rejectValue: string }>} */
export const makeOffer = createAsyncThunk('driverTrip/makeOffer', async ({ tripId, ...offer }, { rejectWithValue, getState }) => {
  try {
    const trip = getState().trip.availableTrips.find(item => item.id === tripId) || null;
    const data = (await makeOfferRequest(tripId, offer)).data.data;
    return { tripId, trip, offer: data.offer };
  } catch (error) { return rejectWithValue(getError(error)); }
});

/** @type {import('@reduxjs/toolkit').AsyncThunk<string, string, { rejectValue: string }>} */
export const cancelOffer = createAsyncThunk('driverTrip/cancelOffer', async (offerId, { rejectWithValue }) => {
  try { await cancelOfferRequest(offerId); return offerId; }
  catch (error) { return rejectWithValue(getError(error)); }
});

const tripSlice = createSlice({
  name: 'driverTrip',
  initialState: { availableTrips: [], socketTripIds: [], offers: [], activeTrip: null, activeTripLoaded: false, activeTripLoading: false, activeTripError: null, loading: false, error: null },
  reducers: {
    setActiveTrip: (state, action) => {
      const known = state.availableTrips.find(trip => trip.id === action.payload?.id) || state.offers.find(offer => offer.tripId === action.payload?.id)?.trip;
      state.activeTrip = { ...known, ...action.payload, status: action.payload?.status || known?.status || 'BOOKED' };
    },
    clearActiveTrip: state => { state.activeTrip = null; },
    clearTripError: state => { state.error = null; },
    updateOffer: (state, action) => {
      state.offers = state.offers.map(offer => offer.id === action.payload.id ? { ...offer, ...action.payload } : offer);
    },
    upsertAvailableTrip: (state, action) => {
      const trip = action.payload;
      const index = state.availableTrips.findIndex(item => item.id === trip.id);
      if (index === -1) state.availableTrips.unshift(trip);
      else state.availableTrips[index] = { ...state.availableTrips[index], ...trip };
      if (!state.socketTripIds.includes(trip.id)) state.socketTripIds.push(trip.id);
    },
    removeAvailableTrip: (state, action) => {
      state.availableTrips = state.availableTrips.filter(trip => trip.id !== action.payload);
      state.socketTripIds = state.socketTripIds.filter(id => id !== action.payload);
    },
    clearAvailableTrips: state => { state.availableTrips = []; },
  },
  extraReducers: builder => builder
    .addCase(fetchAvailableTrips.pending, state => { state.loading = true; state.error = null; })
    .addCase(fetchAvailableTrips.fulfilled, (state, action) => {
      state.loading = false;
      const refreshed = new Map(action.payload.map(trip => [trip.id, trip]));
      state.availableTrips.filter(trip => state.socketTripIds.includes(trip.id)).forEach(trip => {
        if (!refreshed.has(trip.id)) refreshed.set(trip.id, trip);
      });
      state.availableTrips = [...refreshed.values()];
    })
    .addCase(fetchAvailableTrips.rejected, (state, action) => { state.loading = false; state.error = action.payload; })
    .addCase(fetchActiveTrip.pending, state => { state.activeTripLoading = true; state.activeTripError = null; })
    .addCase(fetchActiveTrip.fulfilled, (state, action) => {
      state.activeTripLoading = false;
      state.activeTripLoaded = true;
      state.activeTrip = action.payload;
      state.activeTripError = null;
    })
    .addCase(fetchActiveTrip.rejected, (state, action) => {
      state.activeTripLoading = false;
      state.activeTripLoaded = true;
      state.activeTripError = action.payload;
      state.error = action.payload;
    })
    .addCase(fetchMyOffers.fulfilled, (state, action) => { state.offers = action.payload; })
    .addCase(makeOffer.fulfilled, (state, action) => {
      const offer = action.payload.offer;
      const savedOffer = { ...offer, tripId: action.payload.tripId, trip: offer.trip || action.payload.trip };
      const index = state.offers.findIndex(item => item.id === offer.id);
      if (index === -1) state.offers.unshift(savedOffer);
      else state.offers[index] = { ...state.offers[index], ...savedOffer };
      state.availableTrips = state.availableTrips.filter(trip => trip.id !== action.payload.tripId);
      state.socketTripIds = state.socketTripIds.filter(id => id !== action.payload.tripId);
    })
    .addCase(makeOffer.rejected, (state, action) => { state.error = action.payload; })
    .addCase(cancelOffer.fulfilled, (state, action) => {
      state.offers = state.offers.map(offer => offer.id === action.payload ? { ...offer, status: 'CANCELLED' } : offer);
    }),
});

export const { setActiveTrip, clearActiveTrip, clearTripError, updateOffer, upsertAvailableTrip, removeAvailableTrip, clearAvailableTrips } = tripSlice.actions;
export default tripSlice.reducer;
