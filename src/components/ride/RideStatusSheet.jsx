import React from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import {
  Search,
  AlertTriangle,
  Clock,
  Navigation,
  CheckCircle2,
  RefreshCw,
  WifiOff,
  Car,
  X,
  Star,
  MapPin,
} from 'lucide-react-native';
import { useTheme } from '../../theme/useTheme';
import { useTranslation } from '../../i18n';
import {
  formatPaise,
  formatToIST,
  formatDistance,
  haversineDistanceMeters,
} from '../../utils/formatters';
import { SOCKET_STATUS } from '../../services/socketService';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Toast from '../ui/Toast';

export function RideStatusSheet({
  currentBooking,
  dispatchStatus,
  activeRide,
  captainLocation,
  scheduledStatus,
  socketStatus,
  isSyncing,
  syncError,
  cancelError,
  pickupCoordinates,
  onSync,
  onRetrySearch,
  onOpenCancel,
  onResetBooking,
}) {
  const { colors, typography, spacing, radius } = useTheme();
  const { t } = useTranslation();

  const rideStatus = activeRide?.status || currentBooking?.status || 'SEARCHING';
  const isScheduled = currentBooking?.mode === 'SCHEDULED';
  const isNoCaptain = rideStatus === 'NO_CAPTAIN';
  const isAssigned = ['ACCEPTED', 'ARRIVED', 'IN_PROGRESS', 'COMPLETED'].includes(rideStatus);
  const captain = activeRide?.captain;
  const totalPaise = activeRide?.fareSnapshot?.totalPaise ?? currentBooking?.totalPaise ?? currentBooking?.fareSnapshot?.totalPaise ?? 0;
  const tripPin = activeRide?.tripPin || currentBooking?.tripPin || '----';

  const captainCoords = captainLocation?.coordinates || captain?.location;
  const approachMeters =
    captainCoords && pickupCoordinates
      ? haversineDistanceMeters(captainCoords, pickupCoordinates)
      : null;
  const etaMinutes = approachMeters !== null ? Math.max(1, Math.round(approachMeters / 350)) : null;

  const isOfflineOrReconnecting =
    socketStatus === SOCKET_STATUS.RECONNECTING || socketStatus === SOCKET_STATUS.ERROR;

  const getBadgeProps = () => {
    if (isNoCaptain) return { label: t('ride.noCaptainBadge'), variant: 'error', icon: AlertTriangle, pulse: false };
    if (rideStatus === 'ARRIVED') return { label: t('ride.captainArrivedBadge'), variant: 'success', icon: CheckCircle2, pulse: true };
    if (rideStatus === 'ACCEPTED') return { label: t('ride.captainAssignedBadge'), variant: 'neon', icon: Navigation, pulse: true };
    if (rideStatus === 'IN_PROGRESS') return { label: t('ride.inProgressBadge'), variant: 'neon', icon: Car, pulse: true };
    if (rideStatus === 'COMPLETED') return { label: t('ride.completedBadge'), variant: 'success', icon: CheckCircle2, pulse: false };
    if (isScheduled) return { label: scheduledStatus || t('ride.scheduledBadge'), variant: 'warning', icon: Clock, pulse: false };
    return { label: t('ride.searchingBadge'), variant: 'neon', icon: Search, pulse: true };
  };

  const badge = getBadgeProps();

  return (
    <View>
      {/* Header Row */}
      <View style={styles.headerRow}>
        <Badge label={badge.label} variant={badge.variant} icon={badge.icon} pulse={badge.pulse} />
        <Pressable
          onPress={onResetBooking}
          accessibilityRole="button"
          accessibilityLabel={t('common.close')}
          style={styles.iconBtn}
        >
          <X size={20} color={colors.textMutedHex} strokeWidth={2.2} />
        </Pressable>
      </View>

      {/* Reconnect / Sync Notice */}
      {(isOfflineOrReconnecting || syncError) && (
        <View
          style={[
            styles.syncBanner,
            { backgroundColor: colors.surfaceRaised, borderColor: colors.warning, borderRadius: radius.md, padding: spacing[2], marginTop: spacing[3] },
          ]}
        >
          <WifiOff size={16} color={colors.warning} strokeWidth={2.2} />
          <Text style={{ flex: 1, color: colors.text, fontSize: typography.scale.bodySmall.fontSize, marginLeft: spacing[2] }}>
            {syncError || t('ride.reconnectingNotice')}
          </Text>
          <Button
            title={isSyncing ? t('common.loading') : t('common.retry')}
            size="sm"
            variant="secondary"
            fullWidth={false}
            icon={RefreshCw}
            onPress={onSync}
          />
        </View>
      )}

      {/* NO CAPTAIN STATE */}
      {isNoCaptain ? (
        <View style={{ marginTop: spacing[4] }}>
          <Text style={{ color: colors.text, fontSize: typography.scale.heading.fontSize, fontWeight: typography.fontWeights.bold }}>
            {t('ride.noCaptainTitle')}
          </Text>
          <Text style={{ color: colors.textMutedHex, fontSize: typography.scale.body.fontSize, marginTop: spacing[1] }}>
            {t('ride.noCaptainDesc')}
          </Text>
          <View style={{ flexDirection: 'row', gap: spacing[3], marginTop: spacing[4] }}>
            <View style={{ flex: 1 }}>
              <Button title={t('ride.retrySearch')} variant="primary" icon={RefreshCw} onPress={onRetrySearch} />
            </View>
            <View style={{ flex: 1 }}>
              <Button title={t('ride.changeVehicle')} variant="secondary" onPress={onResetBooking} />
            </View>
          </View>
        </View>
      ) : (
        <View>
          {/* Main Headline */}
          <Text style={{ color: colors.text, fontSize: typography.scale.heading.fontSize, fontWeight: typography.fontWeights.bold, marginTop: spacing[3] }}>
            {rideStatus === 'ARRIVED'
              ? t('ride.captainArrivedTitle')
              : rideStatus === 'ACCEPTED'
                ? t('ride.captainAssignedTitle')
                : isScheduled
                  ? t('booking.scheduledConfirmed')
                  : t('booking.searchingCaptain')}
          </Text>

          {/* Search Progress / Scheduled IST Time */}
          {!isAssigned && (
            <View style={[styles.infoBox, { backgroundColor: colors.surfaceRaised, borderColor: colors.border, borderRadius: radius.lg, padding: spacing[3], marginTop: spacing[3] }]}>
              {isScheduled ? (
                <View style={styles.rowAlign}>
                  <Clock size={18} color={colors.warning} strokeWidth={2.2} />
                  <View style={{ flex: 1, marginLeft: spacing[2] }}>
                    <Text style={{ color: colors.text, fontSize: typography.scale.bodyMedium.fontSize, fontWeight: typography.fontWeights.bold }}>
                      {t('booking.scheduledTime')}: {formatToIST(currentBooking?.scheduledFor)}
                    </Text>
                    <Text style={{ color: colors.textMutedHex, fontSize: typography.scale.bodySmall.fontSize, marginTop: 2 }}>
                      {t('booking.scheduledSubtitle')}
                    </Text>
                  </View>
                </View>
              ) : (
                <View style={styles.rowAlign}>
                  <MapPin size={18} color={colors.primary} strokeWidth={2.2} />
                  <View style={{ flex: 1, marginLeft: spacing[2] }}>
                    <Text style={{ color: colors.text, fontSize: typography.scale.bodyMedium.fontSize, fontWeight: typography.fontWeights.bold }}>
                      {t('ride.dispatchRoundLabel')} {dispatchStatus?.roundNumber || 1} • {formatDistance(dispatchStatus?.searchRadiusMetres || 1500)}
                    </Text>
                    <Text style={{ color: colors.textMutedHex, fontSize: typography.scale.bodySmall.fontSize, marginTop: 2 }}>
                      {t('ride.searchingSubtext')}
                    </Text>
                  </View>
                </View>
              )}
            </View>
          )}

          {/* Captain Assigned & Live Pickup Tracking Card */}
          {isAssigned && (
            <View style={[styles.infoBox, { backgroundColor: colors.surfaceRaised, borderColor: colors.primary, borderRadius: radius.lg, padding: spacing[3], marginTop: spacing[3] }]}>
              <View style={styles.captainTopRow}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontSize: typography.scale.subheading.fontSize, fontWeight: typography.fontWeights.bold }}>
                    {captain?.name || t('ride.captainAssignedFallback')}
                  </Text>
                  <Text style={{ color: colors.textMutedHex, fontSize: typography.scale.bodySmall.fontSize, marginTop: 2 }}>
                    {captain?.vehicleModel || activeRide?.vehicleType || currentBooking?.vehicleType}
                    {captain?.plateNumber ? ` • ${captain.plateNumber}` : ''}
                  </Text>
                </View>
                {captain?.rating && (
                  <View style={[styles.ratingPill, { backgroundColor: colors.surfaceCard, borderColor: colors.border, borderRadius: radius.full }]}>
                    <Star size={14} color={colors.warning} strokeWidth={2.2} />
                    <Text style={{ color: colors.text, fontSize: typography.scale.bodySmall.fontSize, fontWeight: typography.fontWeights.bold, marginLeft: 4 }}>
                      {captain.rating}
                    </Text>
                  </View>
                )}
              </View>

              {approachMeters !== null && rideStatus === 'ACCEPTED' && (
                <View style={[styles.approachRow, { borderTopColor: colors.border, marginTop: spacing[2], paddingTop: spacing[2] }]}>
                  <Navigation size={15} color={colors.primary} strokeWidth={2.2} />
                  <Text style={{ color: colors.text, fontSize: typography.scale.bodySmall.fontSize, fontWeight: typography.fontWeights.semibold, marginLeft: spacing[2] }}>
                    {formatDistance(approachMeters)} {t('ride.away')} • ~{etaMinutes} {t('ride.minsEta')}
                  </Text>
                </View>
              )}
            </View>
          )}

          {/* Customer Trip PIN Display */}
          <View style={[styles.pinBox, { backgroundColor: colors.surfaceRaised, borderColor: colors.primary, borderRadius: radius.lg, padding: spacing[3], marginVertical: spacing[3] }]}>
            <Text style={{ color: colors.textMutedHex, fontSize: typography.scale.caption.fontSize, fontWeight: typography.fontWeights.bold, letterSpacing: 0.8 }}>
              START RIDE OTP / PIN
            </Text>
            <Text style={{ color: colors.primary, fontSize: typography.scale.display.fontSize, fontWeight: typography.fontWeights.extrabold, letterSpacing: 4, marginVertical: spacing[1] }}>
              {tripPin}
            </Text>
            <Text style={{ color: colors.textMutedHex, fontSize: typography.scale.caption.fontSize }}>
              {t('ride.pinHelper')}
            </Text>
          </View>

          {/* Authoritative Server Fare */}
          <View style={[styles.fareRow, { borderTopColor: colors.border, paddingTop: spacing[2] }]}>
            <Text style={{ color: colors.textMutedHex, fontSize: typography.scale.body.fontSize }}>
              {t('ride.serverFareTotal')}
            </Text>
            <Text style={{ color: colors.text, fontSize: typography.scale.subheading.fontSize, fontWeight: typography.fontWeights.extrabold }}>
              {formatPaise(totalPaise)}
            </Text>
          </View>

          {cancelError && <Toast message={cancelError} variant="error" style={{ marginTop: spacing[2] }} />}

          {['SEARCHING', 'SCHEDULED_CONFIRMED', 'ACCEPTED', 'ARRIVED'].includes(rideStatus) && (
            <Button
              title={t('booking.cancelRide')}
              variant="destructive"
              size="default"
              style={{ marginTop: spacing[3] }}
              onPress={onOpenCancel}
            />
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  iconBtn: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  syncBanner: { flexDirection: 'row', alignItems: 'center', borderWidth: 1 },
  infoBox: { borderWidth: 1 },
  rowAlign: { flexDirection: 'row', alignItems: 'center' },
  captainTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  ratingPill: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1 },
  approachRow: { flexDirection: 'row', alignItems: 'center', borderTopWidth: 1 },
  pinBox: { alignItems: 'center', borderWidth: 1.5 },
  fareRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1 },
});

export default RideStatusSheet;
