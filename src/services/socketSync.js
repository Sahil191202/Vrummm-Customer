/**
 * Socket-to-Store Sync Hook
 * Connects Socket.IO when authenticated, routes deduplicated events into bookingStore,
 * forces authoritative REST resync after every reconnect, and revokes session on SESSION_REVOKED.
 */

import { useEffect } from 'react';
import { socketService, SOCKET_EVENTS, SOCKET_STATUS } from './socketService';
import { useAuthStore } from '../store/authStore';
import { useBookingStore } from '../store/bookingStore';

export function useSocketSync() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const logout = useAuthStore((s) => s.logout);

  const currentBookingId = useBookingStore((s) => s.currentBooking?._id || s.currentBooking?.bookingId);
  const currentStatus = useBookingStore((s) => s.activeRide?.status || s.currentBooking?.status);
  const setSocketStatus = useBookingStore((s) => s.setSocketStatus);
  const handleSocketEvent = useBookingStore((s) => s.handleSocketEvent);
  const syncActiveState = useBookingStore((s) => s.syncActiveState);

  useEffect(() => {
    if (!isAuthenticated) {
      socketService.disconnect();
      setSocketStatus(SOCKET_STATUS.DISCONNECTED);
      return;
    }

    socketService.connect();

    const unsubStatus = socketService.onStatusChange((next) => {
      setSocketStatus(next);
    });

    const unsubReconnect = socketService.onReconnect(() => {
      syncActiveState();
    });

    const trackedEvents = [
      SOCKET_EVENTS.BOOKING_SEARCH_STATUS,
      SOCKET_EVENTS.BOOKING_NO_CAPTAIN,
      SOCKET_EVENTS.OFFER_ACCEPTED,
      SOCKET_EVENTS.SCHEDULED_BOOKING_CHANGED,
      SOCKET_EVENTS.RIDE_STATE_CHANGED,
      SOCKET_EVENTS.RIDE_LOCATION_SIMULATED,
    ];

    const unsubEvents = trackedEvents.map((evt) =>
      socketService.on(evt, (payload) => handleSocketEvent(evt, payload)),
    );

    const unsubRevoked = socketService.on(SOCKET_EVENTS.SESSION_REVOKED, () => {
      logout();
    });

    return () => {
      unsubStatus();
      unsubReconnect();
      unsubRevoked();
      unsubEvents.forEach((u) => u());
    };
  }, [isAuthenticated, logout, setSocketStatus, handleSocketEvent, syncActiveState]);

  // Fallback REST polling while active searching/tracking and socket is not connected
  useEffect(() => {
    if (!currentBookingId) return undefined;
    const isActivePhase = ['SEARCHING', 'ACCEPTED', 'ARRIVED'].includes(currentStatus);
    if (!isActivePhase) return undefined;

    const timer = setInterval(() => {
      if (!socketService.isConnected()) {
        syncActiveState();
      }
    }, 6000);

    return () => clearInterval(timer);
  }, [currentBookingId, currentStatus, syncActiveState]);
}

export default useSocketSync;
