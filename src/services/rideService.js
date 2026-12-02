/**
 * Ride Service
 * Thin REST client for /api/v1/rides endpoints.
 */

import { apiRequest } from './apiClient';

export const rideService = {
  /**
   * Fetch authoritative ride record from the server.
   * @param {string} rideId
   * @returns {Promise<object>}
   */
  async getRide(rideId) {
    if (!rideId) {
      throw new Error('rideId is required');
    }
    const res = await apiRequest(`/rides/${encodeURIComponent(rideId)}`, {
      method: 'GET',
      requiresAuth: true,
    });
    return res.data;
  },

  /**
   * List customer rides.
   * @param {object} params
   */
  async listMyRides(params = {}) {
    const query = new URLSearchParams(params).toString();
    const res = await apiRequest(`/rides/mine${query ? `?${query}` : ''}`, {
      method: 'GET',
      requiresAuth: true,
    });
    return res.data;
  },

  /**
   * Cancel an assigned ride (ACCEPTED or ARRIVED).
   * @param {string} rideId
   * @param {string} reason
   * @returns {Promise<object>}
   */
  async cancelRide(rideId, reason = 'User requested') {
    if (!rideId) {
      throw new Error('rideId is required');
    }
    const res = await apiRequest(`/rides/${encodeURIComponent(rideId)}/cancel`, {
      method: 'POST',
      body: { reason },
      requiresAuth: true,
    });
    return res.data;
  },
};

export default rideService;
