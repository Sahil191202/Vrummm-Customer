import { createSocketClient, SOCKET_EVENTS, SOCKET_STATUS } from '../services/socketService';

function createMockSocket() {
  const listeners = new Map();
  const ioListeners = new Map();

  return {
    connected: false,
    emit: jest.fn(),
    disconnect: jest.fn(function () {
      this.connected = false;
    }),
    removeAllListeners: jest.fn(() => listeners.clear()),
    on: jest.fn((event, cb) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(cb);
    }),
    io: {
      on: jest.fn((event, cb) => {
        if (!ioListeners.has(event)) ioListeners.set(event, new Set());
        ioListeners.get(event).add(cb);
      }),
    },
    _trigger(event, payload) {
      if (event === 'connect') this.connected = true;
      if (event === 'disconnect') this.connected = false;
      listeners.get(event)?.forEach((cb) => cb(payload));
    },
    _triggerIo(event, payload) {
      ioListeners.get(event)?.forEach((cb) => cb(payload));
    },
  };
}

describe('Socket Service (Phase C)', () => {
  test('connects using access token in auth handshake and refuses empty token', async () => {
    const mockSocket = createMockSocket();
    const ioFactory = jest.fn(() => mockSocket);
    const client = createSocketClient(ioFactory);

    const noToken = await client.connect('');
    expect(noToken).toBeNull();
    expect(ioFactory).not.toHaveBeenCalled();

    await client.connect('jwt_test_token_123');
    expect(ioFactory).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        auth: { token: 'jwt_test_token_123' },
      }),
    );
  });

  test('deduplicates events by eventId and rejects older versions', async () => {
    const mockSocket = createMockSocket();
    const client = createSocketClient(() => mockSocket);
    await client.connect('jwt_test_token_123');

    const received = [];
    client.on(SOCKET_EVENTS.BOOKING_SEARCH_STATUS, (p) => received.push(p));

    // Version 2 arrives
    mockSocket._trigger(SOCKET_EVENTS.BOOKING_SEARCH_STATUS, {
      eventId: 'evt_1',
      version: 2,
      bookingId: 'bk_1',
      roundNumber: 2,
    });
    // Exact duplicate eventId
    mockSocket._trigger(SOCKET_EVENTS.BOOKING_SEARCH_STATUS, {
      eventId: 'evt_1',
      version: 2,
      bookingId: 'bk_1',
      roundNumber: 2,
    });
    // Older version 1 with new eventId
    mockSocket._trigger(SOCKET_EVENTS.BOOKING_SEARCH_STATUS, {
      eventId: 'evt_2',
      version: 1,
      bookingId: 'bk_1',
      roundNumber: 1,
    });
    // Newer version 3
    mockSocket._trigger(SOCKET_EVENTS.BOOKING_SEARCH_STATUS, {
      eventId: 'evt_3',
      version: 3,
      bookingId: 'bk_1',
      roundNumber: 3,
    });

    expect(received.map((r) => r.roundNumber)).toEqual([2, 3]);
  });

  test('prevents regressive ride states while allowing forward multi-room transitions', async () => {
    const mockSocket = createMockSocket();
    const client = createSocketClient(() => mockSocket);
    await client.connect('jwt_test_token_123');

    const states = [];
    client.on(SOCKET_EVENTS.RIDE_STATE_CHANGED, (p) => states.push(p.status));

    mockSocket._trigger(SOCKET_EVENTS.RIDE_STATE_CHANGED, { eventId: 'r1', version: 2, rideId: 'rd_1', status: 'ARRIVED' });
    mockSocket._trigger(SOCKET_EVENTS.RIDE_STATE_CHANGED, { eventId: 'r2', version: 1, rideId: 'rd_1', status: 'ACCEPTED' });
    mockSocket._trigger(SOCKET_EVENTS.RIDE_STATE_CHANGED, { eventId: 'r3', version: 2, rideId: 'rd_1', status: 'IN_PROGRESS' });

    expect(states).toEqual(['ARRIVED', 'IN_PROGRESS']);
  });

  test('triggers reconnect resync and re-joins active ride room on reconnect', async () => {
    const mockSocket = createMockSocket();
    const client = createSocketClient(() => mockSocket);
    const onReconnect = jest.fn();
    client.onReconnect(onReconnect);

    await client.connect('jwt_test_token_123');
    mockSocket._trigger('connect');
    expect(client.getStatus()).toBe(SOCKET_STATUS.CONNECTED);
    expect(onReconnect).not.toHaveBeenCalled();

    client.joinRideRoom('rd_77');
    expect(mockSocket.emit).toHaveBeenCalledWith('ride:join', { rideId: 'rd_77' });

    mockSocket._trigger('disconnect');
    expect(client.getStatus()).toBe(SOCKET_STATUS.RECONNECTING);

    mockSocket._trigger('connect');
    expect(onReconnect).toHaveBeenCalledTimes(1);
    expect(mockSocket.emit).toHaveBeenCalledWith('ride:join', { rideId: 'rd_77' });
  });
});
