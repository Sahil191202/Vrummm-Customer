/**
 * Real-time Socket.IO Service
 * - Authenticates via session access token (never anonymous, never logs token).
 * - Joins only server-authorized rooms (`user:{userId}` automatically, `ride:join` when assigned).
 * - Deduplicates events by `eventId` and drops older versions / regressive ride states.
 * - Triggers authoritative REST resync on reconnect before UI trusts any state.
 */

import { io } from 'socket.io-client';
import { tokenStorage } from './storage';
import { API_BASE_URL } from './apiClient';

export const SOCKET_EVENTS = Object.freeze({
  OFFER_NEW: 'offer.new',
  OFFER_EXPIRED: 'offer.expired',
  OFFER_ACCEPTED: 'offer.accepted',
  ASSIGNMENT_LOST: 'assignment.lost',
  BOOKING_SEARCH_STATUS: 'booking.searchStatus',
  BOOKING_NO_CAPTAIN: 'booking.noCaptain',
  RIDE_STATE_CHANGED: 'ride.stateChanged',
  RIDE_LOCATION_SIMULATED: 'ride.locationSimulated',
  SCHEDULED_BOOKING_CHANGED: 'booking.scheduledChanged',
  PAYMENT_STATUS: 'payment.status',
  SAFETY_INCIDENT: 'safety.incident',
  SESSION_REVOKED: 'session.revoked',
});

export const SOCKET_STATUS = Object.freeze({
  DISCONNECTED: 'DISCONNECTED',
  CONNECTING: 'CONNECTING',
  CONNECTED: 'CONNECTED',
  RECONNECTING: 'RECONNECTING',
  ERROR: 'ERROR',
});

const RIDE_STATUS_RANK = Object.freeze({
  ACCEPTED: 1,
  ARRIVED: 2,
  IN_PROGRESS: 3,
  COMPLETED: 4,
  CANCELLED: 4,
});

const MAX_SEEN_EVENT_IDS = 500;

export function resolveSocketUrl() {
  const explicit =
    typeof process !== 'undefined' ? process.env?.EXPO_PUBLIC_SOCKET_URL : undefined;
  if (explicit) return explicit;
  return API_BASE_URL.replace(/\/api\/v1\/?$/, '');
}

export function createSocketClient(ioFactory = io) {
  let socket = null;
  let status = SOCKET_STATUS.DISCONNECTED;
  let hasConnectedOnce = false;
  let activeRideId = null;

  const seenEventIds = new Set();
  const lastVersionByKey = new Map();
  const lastRideRankByRideId = new Map();

  const statusListeners = new Set();
  const eventListeners = new Map();
  const reconnectListeners = new Set();

  function setStatus(nextStatus) {
    status = nextStatus;
    statusListeners.forEach((cb) => {
      try {
        cb(status);
      } catch {
        // Isolate subscriber errors
      }
    });
  }

  function recordEventId(eventId) {
    if (!eventId) return true;
    if (seenEventIds.has(eventId)) return false;
    if (seenEventIds.size >= MAX_SEEN_EVENT_IDS) {
      const oldest = seenEventIds.values().next().value;
      if (oldest) seenEventIds.delete(oldest);
    }
    seenEventIds.add(eventId);
    return true;
  }

  function shouldAcceptEvent(eventName, payload) {
    if (!payload || typeof payload !== 'object') return false;
    if (!recordEventId(payload.eventId)) return false;

    const entityId = payload.rideId || payload.bookingId || 'global';
    const key = `${eventName}:${entityId}`;
    const incomingVersion = typeof payload.version === 'number' ? payload.version : null;

    if (eventName === SOCKET_EVENTS.RIDE_STATE_CHANGED && payload.status) {
      const incomingRank = RIDE_STATUS_RANK[payload.status] || 0;
      const prevRank = lastRideRankByRideId.get(entityId) || 0;
      if (incomingRank < prevRank) {
        return false;
      }
      if (incomingRank === prevRank && incomingVersion !== null) {
        const prevVersion = lastVersionByKey.get(key) ?? -1;
        if (incomingVersion <= prevVersion) return false;
      }
      lastRideRankByRideId.set(entityId, incomingRank);
      if (incomingVersion !== null) {
        lastVersionByKey.set(key, Math.max(lastVersionByKey.get(key) ?? 0, incomingVersion));
      }
      return true;
    }

    if (incomingVersion !== null) {
      const prevVersion = lastVersionByKey.get(key) ?? -1;
      if (incomingVersion <= prevVersion) {
        return false;
      }
      lastVersionByKey.set(key, incomingVersion);
    }

    return true;
  }

  function dispatchEvent(eventName, payload) {
    if (!shouldAcceptEvent(eventName, payload)) return;
    const handlers = eventListeners.get(eventName);
    if (!handlers) return;
    handlers.forEach((cb) => {
      try {
        cb(payload);
      } catch {
        // Isolate listener failures
      }
    });
  }

  async function connect(tokenOverride) {
    const token = tokenOverride || (await tokenStorage.getAccessToken());
    if (!token) {
      setStatus(SOCKET_STATUS.DISCONNECTED);
      return null;
    }

    if (socket && socket.connected) {
      return socket;
    }

    if (socket) {
      socket.removeAllListeners();
      socket.disconnect();
    }

    setStatus(SOCKET_STATUS.CONNECTING);
    const socketUrl = resolveSocketUrl();

    socket = ioFactory(socketUrl, {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1500,
      reconnectionDelayMax: 10000,
    });

    socket.on('connect', () => {
      const isReconnect = hasConnectedOnce;
      hasConnectedOnce = true;
      setStatus(SOCKET_STATUS.CONNECTED);

      if (activeRideId) {
        socket.emit('ride:join', { rideId: activeRideId });
      }

      if (isReconnect) {
        reconnectListeners.forEach((cb) => {
          try {
            cb();
          } catch {
            // Isolate reconnect callback error
          }
        });
      }
    });

    socket.on('disconnect', () => {
      setStatus(SOCKET_STATUS.RECONNECTING);
    });

    socket.on('connect_error', () => {
      setStatus(hasConnectedOnce ? SOCKET_STATUS.RECONNECTING : SOCKET_STATUS.ERROR);
    });

    if (socket.io && typeof socket.io.on === 'function') {
      socket.io.on('reconnect_attempt', () => setStatus(SOCKET_STATUS.RECONNECTING));
      socket.io.on('reconnect', () => {
        setStatus(SOCKET_STATUS.CONNECTED);
        if (activeRideId) {
          socket.emit('ride:join', { rideId: activeRideId });
        }
        reconnectListeners.forEach((cb) => {
          try {
            cb();
          } catch {
            // Isolate reconnect callback error
          }
        });
      });
    }

    Object.values(SOCKET_EVENTS).forEach((eventName) => {
      socket.on(eventName, (payload) => dispatchEvent(eventName, payload));
    });

    return socket;
  }

  function joinRideRoom(rideId) {
    if (!rideId || typeof rideId !== 'string') return;
    activeRideId = rideId;
    if (socket && socket.connected) {
      socket.emit('ride:join', { rideId });
    }
  }

  function leaveRideTracking() {
    activeRideId = null;
  }

  function disconnect() {
    activeRideId = null;
    hasConnectedOnce = false;
    seenEventIds.clear();
    lastVersionByKey.clear();
    lastRideRankByRideId.clear();
    if (socket) {
      socket.removeAllListeners();
      socket.disconnect();
      socket = null;
    }
    setStatus(SOCKET_STATUS.DISCONNECTED);
  }

  function on(eventName, handler) {
    if (!eventListeners.has(eventName)) {
      eventListeners.set(eventName, new Set());
    }
    eventListeners.get(eventName).add(handler);
    return () => {
      eventListeners.get(eventName)?.delete(handler);
    };
  }

  function onStatusChange(handler) {
    statusListeners.add(handler);
    handler(status);
    return () => statusListeners.delete(handler);
  }

  function onReconnect(handler) {
    reconnectListeners.add(handler);
    return () => reconnectListeners.delete(handler);
  }

  return {
    connect,
    disconnect,
    joinRideRoom,
    leaveRideTracking,
    on,
    onStatusChange,
    onReconnect,
    getStatus: () => status,
    isConnected: () => Boolean(socket && socket.connected),
    // Exposed strictly for unit testing deduplication logic
    _handleIncomingForTest: dispatchEvent,
  };
}

export const socketService = createSocketClient();
export default socketService;
