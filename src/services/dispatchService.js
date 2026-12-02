/**
 * Dispatch Service
 * Thin REST client for /api/v1/dispatch endpoints.
 */

import { apiRequest } from './apiClient';

export const dispatchService = {
  /**
   * Fetch authoritative dispatch search status and rounds for a booking.
   * @param {string} bookingId
   * @returns {Promise<{ bookingStatus: string, rounds: Array }>}
   */
  async getDispatchStatus(bookingId) {
    if (!bookingId) {
      throw new Error('bookingId is required');
    }
    const res = await apiRequest(`/dispatch/status/${encodeURIComponent(bookingId)}`, {
      method: 'GET',
      requiresAuth: true,
    });
    return res.data;
  },
};

export default dispatchService;
