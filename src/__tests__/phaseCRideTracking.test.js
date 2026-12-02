import React from 'react';
import { render, fireEvent, waitFor, act } from '@testing-library/react-native';
import { HomeScreen } from '../screens/HomeScreen';
import { useBookingStore } from '../store/bookingStore';
import { SOCKET_EVENTS, SOCKET_STATUS } from '../services/socketService';
import { bookingService } from '../services/bookingService';
import { rideService } from '../services/rideService';
import { dispatchService } from '../services/dispatchService';
import { locationService } from '../services/locationService';

jest.setTimeout(15000);

describe('Phase C: Searching, Assignment, Pickup Tracking & Cancel Dialog', () => {
  const navigationMock = {
    navigate: jest.fn(),
    goBack: jest.fn(),
  };

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(locationService, 'getCurrentLocation').mockResolvedValue(null);
    jest.spyOn(bookingService, 'getFareQuote').mockResolvedValue({
      vehicleType: 'BIKE',
      totalPaise: 4500,
      breakdown: {
        baseFarePaise: 2000,
        distanceCharge: { distanceMetres: 3000, ratePerKmPaise: 900, amountPaise: 2000 },
        timeCharge: { durationMinutes: 8, ratePerMinutePaise: 100, amountPaise: 300 },
        taxes: [{ label: 'GST (5%)', basisPoints: 500, amountPaise: 200 }],
        totalTaxPaise: 200,
      },
    });
    useBookingStore.getState().resetBooking();
    useBookingStore.setState({
      pickup: {
        name: 'Bandra Hill Road',
        address: 'Hill Road, Bandra West',
        coordinates: [72.8258, 19.0544],
      },
      drop: {
        name: 'BKC',
        address: 'Bandra Kurla Complex',
        coordinates: [72.8687, 19.0657],
      },
    });
  });

  test('renders dispatch round progress and transitions to No Captain state with retry', async () => {
    useBookingStore.setState({
      currentBooking: {
        _id: 'bk_phase_c_1',
        vehicleType: 'BIKE',
        mode: 'INSTANT',
        status: 'SEARCHING',
        totalPaise: 4500,
        tripPin: '4921',
      },
      dispatchStatus: {
        bookingStatus: 'SEARCHING',
        roundNumber: 2,
        searchRadiusMetres: 3000,
        offeredCount: 3,
      },
    });

    const { getByText } = await render(<HomeScreen navigation={navigationMock} />);

    expect(getByText(/Search Round 2/)).toBeTruthy();
    expect(getByText(/3.0 km/)).toBeTruthy();

    await act(async () => {
      useBookingStore.getState().handleSocketEvent(SOCKET_EVENTS.BOOKING_NO_CAPTAIN, {
        eventId: 'ev_nc_1',
        version: 1,
        bookingId: 'bk_phase_c_1',
      });
    });

    await waitFor(() => {
      expect(getByText('No captains available nearby')).toBeTruthy();
      expect(getByText('Retry Search')).toBeTruthy();
    });
  });

  test('handles Captain assignment, simulated location approach, arrival, and cancel fee dialog', async () => {
    jest.spyOn(bookingService, 'getBooking').mockResolvedValue({
      _id: 'bk_phase_c_2',
      rideId: 'rd_phase_c_2',
      status: 'ACCEPTED',
      vehicleType: 'AUTO',
      totalPaise: 6200,
      tripPin: '7310',
    });
    jest.spyOn(rideService, 'getRide').mockResolvedValue({
      _id: 'rd_phase_c_2',
      bookingId: 'bk_phase_c_2',
      status: 'ACCEPTED',
      vehicleType: 'AUTO',
      tripPin: '7310',
      cancellationFeePaise: 2000,
      captain: {
        name: 'Ramesh Patil',
        rating: 4.9,
        vehicleModel: 'Bajaj RE',
        plateNumber: 'MH-02-AU-4411',
        location: [72.8358, 19.0604],
      },
      fareSnapshot: { totalPaise: 6200 },
    });
    const cancelSpy = jest.spyOn(rideService, 'cancelRide').mockResolvedValue({
      _id: 'rd_phase_c_2',
      status: 'CANCELLED',
    });

    useBookingStore.setState({
      currentBooking: {
        _id: 'bk_phase_c_2',
        vehicleType: 'AUTO',
        mode: 'INSTANT',
        status: 'SEARCHING',
        totalPaise: 6200,
        tripPin: '7310',
      },
    });

    const { getByText } = await render(<HomeScreen navigation={navigationMock} />);

    // Captain accepts offer -> triggers authoritative REST sync
    await act(async () => {
      useBookingStore.getState().handleSocketEvent(SOCKET_EVENTS.RIDE_STATE_CHANGED, {
        eventId: 'ev_acc_1',
        version: 1,
        rideId: 'rd_phase_c_2',
        status: 'ACCEPTED',
      });
    });

    await waitFor(() => {
      expect(getByText('Ramesh Patil')).toBeTruthy();
      expect(getByText(/MH-02-AU-4411/)).toBeTruthy();
      expect(getByText('7310')).toBeTruthy();
    });

    // Simulated captain location moves closer
    await act(async () => {
      useBookingStore.getState().handleSocketEvent(SOCKET_EVENTS.RIDE_LOCATION_SIMULATED, {
        eventId: 'ev_loc_1',
        version: 2,
        rideId: 'rd_phase_c_2',
        coordinates: [72.8265, 19.055],
        speedKmh: 24.5,
      });
    });

    await waitFor(() => {
      expect(getByText(/away/)).toBeTruthy();
    });

    // Open cancel dialog -> verify server-provided ₹20 fee is shown before confirmation
    await act(async () => {
      fireEvent.press(getByText('Cancel Ride'));
    });

    await waitFor(() => {
      expect(getByText('Cancel this ride?')).toBeTruthy();
      expect(getByText('Cancellation Fee: ₹20')).toBeTruthy();
    });

    await act(async () => {
      fireEvent.press(getByText('Confirm Cancel'));
    });

    await waitFor(() => {
      expect(cancelSpy).toHaveBeenCalledWith('rd_phase_c_2', expect.any(String));
      expect(useBookingStore.getState().currentBooking).toBeNull();
    });
  });

  test('displays reconnecting banner and triggers authoritative REST sync on retry', async () => {
    const getBookingSpy = jest.spyOn(bookingService, 'getBooking').mockResolvedValue({
      _id: 'bk_phase_c_3',
      status: 'SEARCHING',
      vehicleType: 'CAB',
      totalPaise: 9500,
    });
    const getDispatchSpy = jest.spyOn(dispatchService, 'getDispatchStatus').mockResolvedValue({
      bookingStatus: 'SEARCHING',
      rounds: [{ roundNumber: 3, searchRadiusMetres: 4500, offeredCaptainIds: ['c1'] }],
    });

    useBookingStore.setState({
      currentBooking: { _id: 'bk_phase_c_3', status: 'SEARCHING', vehicleType: 'CAB', totalPaise: 9500 },
    });

    const { getByText } = await render(<HomeScreen navigation={navigationMock} />);

    // Simulate connection drop during active booking
    await act(async () => {
      useBookingStore.getState().setSocketStatus(SOCKET_STATUS.RECONNECTING);
    });

    expect(getByText('Reconnecting to live updates...')).toBeTruthy();

    await act(async () => {
      fireEvent.press(getByText('Retry'));
    });

    await waitFor(() => {
      expect(getBookingSpy).toHaveBeenCalledWith('bk_phase_c_3');
      expect(getDispatchSpy).toHaveBeenCalledWith('bk_phase_c_3');
      expect(getByText(/Search Round 3/)).toBeTruthy();
    });
  });
});
