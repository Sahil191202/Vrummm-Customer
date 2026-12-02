/**
 * Booking & Active Ride Store (Zustand)
 * Single source of truth is always the backend REST + Socket.IO stream.
 */

import { create } from 'zustand';
import { bookingService } from '../services/bookingService';
import { dispatchService } from '../services/dispatchService';
import { rideService } from '../services/rideService';
import { socketService, SOCKET_EVENTS, SOCKET_STATUS } from '../services/socketService';
import { generateIdempotencyKey } from '../utils/idempotency';

const DEFAULT_PICKUP = {
  name: 'Bandra Hill Road',
  address: 'Hill Road, Bandra West, Mumbai, Maharashtra 400050',
  coordinates: [72.8258, 19.0544],
};

const EMPTY_QUOTES = { BIKE: null, AUTO: null, CAB: null };

export const useBookingStore = create((set, get) => ({
  pickup: DEFAULT_PICKUP,
  drop: null,
  vehicleType: 'BIKE',
  mode: 'INSTANT',
  scheduledFor: null,

  quotes: { ...EMPTY_QUOTES },
  quote: null,
  isLoadingQuotes: false,
  quotesError: null,

  isCreatingBooking: false,
  bookingError: null,
  currentBooking: null,
  activeIdempotencyKey: null,

  // Phase C: Searching, Assignment & Pickup Tracking
  dispatchStatus: null,
  activeRide: null,
  captainLocation: null,
  scheduledStatus: null,
  socketStatus: SOCKET_STATUS.DISCONNECTED,
  isSyncing: false,
  syncError: null,
  isCancelling: false,
  cancelError: null,

  setPickup: (pickup) => {
    set({ pickup, quotes: { ...EMPTY_QUOTES }, quote: null });
    get().fetchQuotes();
  },

  setDrop: (drop) => {
    set({ drop, quotes: { ...EMPTY_QUOTES }, quote: null });
    get().fetchQuotes();
  },

  swapPickupAndDrop: () => {
    const { pickup, drop } = get();
    if (!pickup || !drop) return;
    set({ pickup: drop, drop: pickup, quotes: { ...EMPTY_QUOTES }, quote: null });
    get().fetchQuotes();
  },

  setVehicleType: (vehicleType) => {
    const quotes = get().quotes;
    set({ vehicleType, quote: quotes[vehicleType] || null });
  },

  setMode: (mode) => set({ mode }),
  setScheduledFor: (scheduledFor) => set({ scheduledFor }),
  setSocketStatus: (socketStatus) => set({ socketStatus }),

  fetchQuotes: async () => {
    const { pickup, drop, vehicleType } = get();
    if (!pickup?.coordinates || !drop?.coordinates) return;
    set({ isLoadingQuotes: true, quotesError: null });
    try {
      const [bikeQuote, autoQuote, cabQuote] = await Promise.all(['BIKE', 'AUTO', 'CAB'].map((vt) =>
        bookingService.getFareQuote({ vehicleType: vt, pickupCoordinates: pickup.coordinates, dropCoordinates: drop.coordinates, zone: 'mumbai' }),
      ));
      const quotesMap = { BIKE: bikeQuote, AUTO: autoQuote, CAB: cabQuote };
      set({ quotes: quotesMap, quote: quotesMap[vehicleType] || bikeQuote, isLoadingQuotes: false });
    } catch (err) {
      set({ quotesError: err.message || 'Unable to fetch fare quotes', isLoadingQuotes: false });
    }
  },
  fetchQuote: () => get().fetchQuotes(),

  createBooking: async () => {
    const { pickup, drop, vehicleType, mode, scheduledFor, activeIdempotencyKey } = get();
    if (!pickup?.coordinates || !drop?.coordinates) {
      set({ bookingError: 'Please select both pickup and drop locations' });
      return { success: false, error: 'Incomplete locations' };
    }
    if (mode === 'SCHEDULED' && !scheduledFor) {
      set({ bookingError: 'Please select scheduled time at least 30 minutes ahead' });
      return { success: false, error: 'Missing scheduled time' };
    }

    const key = activeIdempotencyKey || generateIdempotencyKey('bk');
    set({ isCreatingBooking: true, bookingError: null, activeIdempotencyKey: key });

    try {
      const res = await bookingService.createBooking({
        vehicleType, mode, pickup, drop, zone: 'mumbai', scheduledFor, idempotencyKey: key,
      });

      set({
        currentBooking: res,
        dispatchStatus: res.status === 'SEARCHING' ? { bookingStatus: 'SEARCHING', roundNumber: 1, searchRadiusMetres: 1500, offeredCount: 0 } : null,
        scheduledStatus: res.mode === 'SCHEDULED' ? (res.status || 'SCHEDULED_CONFIRMED') : null,
        activeRide: null,
        captainLocation: null,
        isCreatingBooking: false,
        activeIdempotencyKey: null,
      });
      return { success: true, booking: res };
    } catch (err) {
      set({ bookingError: err.message || 'Booking failed. Please try again.', isCreatingBooking: false });
      return { success: false, error: err.message };
    }
  },

  retrySearch: async () => {
    set({ activeIdempotencyKey: generateIdempotencyKey('bk'), bookingError: null, currentBooking: null });
    return get().createBooking();
  },

  /**
   * Authoritative REST refetch (required after socket reconnect or manual retry).
   */
  syncActiveState: async () => {
    const { currentBooking, activeRide } = get();
    const bookingId = currentBooking?._id || currentBooking?.bookingId;
    if (!bookingId) return;

    set({ isSyncing: true, syncError: null });
    try {
      const freshBooking = await bookingService.getBooking(bookingId);
      let nextDispatch = get().dispatchStatus;
      let nextRide = activeRide;

      if (freshBooking.status === 'SEARCHING') {
        const dispatchRes = await dispatchService.getDispatchStatus(bookingId).catch(() => null);
        if (dispatchRes) {
          const latestRound = dispatchRes.rounds?.[dispatchRes.rounds.length - 1];
          nextDispatch = {
            bookingStatus: dispatchRes.bookingStatus,
            roundNumber: latestRound?.roundNumber || 1,
            searchRadiusMetres: latestRound?.searchRadiusMetres || 1500,
            offeredCount: latestRound?.offeredCaptainIds?.length || 0,
          };
        }
      }

      const rideId = freshBooking.rideId || activeRide?._id || activeRide?.rideId;
      if (rideId) {
        socketService.joinRideRoom(String(rideId));
        const freshRide = await rideService.getRide(String(rideId)).catch(() => null);
        if (freshRide) {
          nextRide = freshRide;
        }
      }

      set({
        currentBooking: freshBooking,
        dispatchStatus: nextDispatch,
        activeRide: nextRide,
        captainLocation: nextRide?.captain?.location
          ? { coordinates: nextRide.captain.location, speedKmh: null, recordedAt: new Date().toISOString() }
          : get().captainLocation,
        isSyncing: false,
        syncError: null,
      });
    } catch (err) {
      set({ isSyncing: false, syncError: err.message || 'Unable to sync live status' });
    }
  },

  /**
   * Handle validated/deduplicated Socket.IO events.
   */
  handleSocketEvent: (eventName, payload) => {
    const { currentBooking, activeRide } = get();
    if (!payload) return;

    if (eventName === SOCKET_EVENTS.BOOKING_SEARCH_STATUS && currentBooking) {
      set({
        dispatchStatus: {
          bookingStatus: payload.status || 'SEARCHING',
          roundNumber: payload.roundNumber || 1,
          searchRadiusMetres: payload.searchRadiusMetres || 1500,
          offeredCount: payload.offeredCount || 0,
        },
      });
      return;
    }

    if (eventName === SOCKET_EVENTS.BOOKING_NO_CAPTAIN && currentBooking) {
      set({
        currentBooking: { ...currentBooking, status: 'NO_CAPTAIN' },
        dispatchStatus: { ...(get().dispatchStatus || {}), bookingStatus: 'NO_CAPTAIN' },
      });
      return;
    }

    if (eventName === SOCKET_EVENTS.SCHEDULED_BOOKING_CHANGED && currentBooking) {
      set({ scheduledStatus: payload.status || 'REMATCHING' });
      get().syncActiveState();
      return;
    }

    if (eventName === SOCKET_EVENTS.OFFER_ACCEPTED || eventName === SOCKET_EVENTS.RIDE_STATE_CHANGED) {
      const rideId = payload.rideId || activeRide?._id;
      if (rideId) {
        socketService.joinRideRoom(String(rideId));
      }
      if (currentBooking) {
        set({
          currentBooking: {
            ...currentBooking,
            rideId: rideId || currentBooking.rideId,
            status: payload.status || 'ACCEPTED',
          },
          activeRide: activeRide
            ? { ...activeRide, status: payload.status || activeRide.status }
            : { _id: rideId, status: payload.status || 'ACCEPTED', vehicleType: currentBooking.vehicleType },
        });
      }
      get().syncActiveState();
      return;
    }

    if (eventName === SOCKET_EVENTS.RIDE_LOCATION_SIMULATED && Array.isArray(payload.coordinates)) {
      set({
        captainLocation: {
          coordinates: payload.coordinates,
          speedKmh: payload.speedKmh ?? null,
          recordedAt: payload.recordedAt || new Date().toISOString(),
        },
      });
    }
  },

  cancelActiveBookingOrRide: async (reason = 'Customer cancelled') => {
    const { currentBooking, activeRide } = get();
    set({ isCancelling: true, cancelError: null });
    try {
      const rideId = activeRide?._id || activeRide?.rideId;
      if (rideId && ['ACCEPTED', 'ARRIVED'].includes(activeRide?.status)) {
        await rideService.cancelRide(String(rideId), reason);
      } else if (currentBooking) {
        const bookingId = currentBooking._id || currentBooking.bookingId;
        await bookingService.cancelBooking(String(bookingId), reason);
      }
      socketService.leaveRideTracking();
      set({
        isCancelling: false,
        cancelError: null,
        currentBooking: null,
        dispatchStatus: null,
        activeRide: null,
        captainLocation: null,
        scheduledStatus: null,
        activeIdempotencyKey: null,
      });
      return { success: true };
    } catch (err) {
      set({ isCancelling: false, cancelError: err.message || 'Cancellation failed' });
      return { success: false, error: err.message };
    }
  },

  resetBooking: () => {
    socketService.leaveRideTracking();
    set({
      drop: null,
      quotes: { ...EMPTY_QUOTES },
      quote: null,
      quotesError: null,
      bookingError: null,
      currentBooking: null,
      dispatchStatus: null,
      activeRide: null,
      captainLocation: null,
      scheduledStatus: null,
      activeIdempotencyKey: null,
      syncError: null,
      cancelError: null,
      mode: 'INSTANT',
      scheduledFor: null,
    });
  },
}));

export default useBookingStore;
