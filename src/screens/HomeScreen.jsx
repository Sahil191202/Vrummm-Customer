import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Search, MapPin, ArrowRight, User, Zap, X, ChevronDown, ChevronUp, Clock } from 'lucide-react-native';
import { useTheme } from '../theme/useTheme';
import { useTranslation } from '../i18n';
import { useBookingStore } from '../store/bookingStore';
import { useSocketSync } from '../services/socketSync';
import { MapView } from '../components/map/MapView';
import VehicleSelector from '../components/booking/VehicleSelector';
import ScheduleTimePicker from '../components/booking/ScheduleTimePicker';
import RideStatusSheet from '../components/ride/RideStatusSheet';
import CancelRideDialog from '../components/ride/CancelRideDialog';
import Logo from '../components/ui/Logo';
import Button from '../components/ui/Button';
import Toast from '../components/ui/Toast';
import { formatPaise } from '../utils/formatters';
import { MUMBAI_LOCATIONS, mapService } from '../services/mapService';
import { locationService } from '../services/locationService';

export function HomeScreen({ navigation }) {
  const { colors, typography, spacing, radius, isDark } = useTheme();
  const { t } = useTranslation();
  const {
    pickup, drop, vehicleType, mode, scheduledFor, quotes, isLoadingQuotes,
    isCreatingBooking, bookingError, currentBooking, dispatchStatus, activeRide,
    captainLocation, scheduledStatus, socketStatus, isSyncing, syncError, isCancelling, cancelError,
    setPickup, setDrop, setVehicleType, setMode, setScheduledFor, fetchQuotes,
    createBooking, retrySearch, syncActiveState, cancelActiveBookingOrRide, resetBooking,
  } = useBookingStore();

  useSocketSync();

  const [isSheetMinimized, setIsSheetMinimized] = useState(false);
  const [mapSelectTarget, setMapSelectTarget] = useState(null);
  const [routeMeta, setRouteMeta] = useState(null);
  const [showCancelDialog, setShowCancelDialog] = useState(false);

  useEffect(() => {
    locationService.getCurrentLocation().then((loc) => { if (loc) setPickup(loc); });
  }, []);

  useEffect(() => {
    if (pickup && drop) fetchQuotes();
    else setRouteMeta(null);
  }, [pickup, drop]);

  const handleRecenter = async () => {
    const loc = await locationService.getCurrentLocation();
    if (loc) setPickup(loc);
    fetchQuotes();
  };

  const handleMapPress = async ({ latitude, longitude }) => {
    const place = await mapService.reverseGeocode([longitude, latitude]);
    if (mapSelectTarget === 'pickup') setPickup(place);
    else { setDrop(place); setIsSheetMinimized(false); }
    setMapSelectTarget(null);
  };

  const handleConfirmCancel = async (reason) => {
    const res = await cancelActiveBookingOrRide(reason);
    if (res?.success) setShowCancelDialog(false);
  };

  const activeQuote = quotes ? quotes[vehicleType] : null;
  const isScheduled = mode === 'SCHEDULED';
  const getButtonTitle = () => isScheduled
    ? (activeQuote ? `Schedule ${vehicleType} (${formatPaise(activeQuote.totalPaise)})` : t('booking.confirmSchedule'))
    : (activeQuote ? `Book Instant ${vehicleType} • ${formatPaise(activeQuote.totalPaise)}` : t('booking.bookInstant'));
  const cancellationFeePaise = activeRide?.cancellationFeePaise ?? currentBooking?.cancellationFeePaise ?? 0;

  return (
    <View style={styles.container}>
      <MapView
        pickupCoordinates={pickup?.coordinates}
        dropCoordinates={drop?.coordinates}
        captainCoordinates={captainLocation?.coordinates}
        onCenterPress={handleRecenter}
        onMapPress={handleMapPress}
        onRouteInfo={(meta) => setRouteMeta(meta)}
      />

      <SafeAreaView style={styles.topBarSafe} pointerEvents="box-none">
        <View style={[styles.topBar, { paddingHorizontal: spacing[4], paddingVertical: spacing[2] }]}>
          <Logo size="sm" layout="horizontal" />
          <Pressable
            onPress={() => setMapSelectTarget(mapSelectTarget ? null : 'drop')}
            style={[styles.onlinePill, { backgroundColor: colors.surfaceCard, borderColor: colors.primary, borderRadius: radius.full }]}
          >
            <View style={[styles.liveDot, { backgroundColor: mapSelectTarget ? colors.warning : colors.neonMint }]} />
            <Text style={[styles.onlineText, { color: colors.primary }]}>
              {mapSelectTarget ? `SELECT ${mapSelectTarget.toUpperCase()} ON MAP` : 'MUMBAI LIVE'}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => navigation.navigate('Profile')}
            accessibilityRole="button"
            accessibilityLabel={t('profile.title')}
            style={[styles.profileBtn, { backgroundColor: colors.surfaceCard, borderColor: colors.border, borderRadius: radius.full }]}
          >
            <User size={18} color={colors.primary} strokeWidth={2.2} />
          </Pressable>
        </View>

        {mapSelectTarget && (
          <View style={[styles.mapPromptBanner, { backgroundColor: colors.surfaceCard, borderColor: colors.primary }]}>
            <Text style={{ color: colors.text, fontSize: 12, fontWeight: '700' }}>
              {t('ride.tapMapPrompt')} ({mapSelectTarget.toUpperCase()})
            </Text>
            <Pressable onPress={() => setMapSelectTarget(null)} style={{ padding: 4 }}>
              <X size={16} color={colors.textMutedHex} />
            </Pressable>
          </View>
        )}
      </SafeAreaView>

      <View
        style={[
          styles.bottomSheet,
          isSheetMinimized && styles.bottomSheetMinimized,
          { backgroundColor: colors.surfaceCard, borderTopColor: colors.border, borderRadius: radius['2xl'] },
        ]}
      >
        <Pressable onPress={() => setIsSheetMinimized(!isSheetMinimized)} style={styles.sheetHandleWrap}>
          <View style={[styles.sheetHandle, { backgroundColor: colors.border }]} />
          {(drop || currentBooking) && (
            <View style={styles.minimizeToggleRow}>
              {isSheetMinimized ? <ChevronUp size={16} color={colors.primary} /> : <ChevronDown size={16} color={colors.textMutedHex} />}
              <Text style={{ fontSize: 11, fontWeight: '700', color: colors.primary, marginLeft: 4 }}>
                {isSheetMinimized ? t('ride.expandSheet') : t('ride.minimizeSheet')}
              </Text>
            </View>
          )}
        </Pressable>

        {isSheetMinimized && (drop || currentBooking) ? (
          <Pressable onPress={() => setIsSheetMinimized(false)} style={[styles.minimizedBar, { paddingHorizontal: spacing[4] }]}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontSize: 13, fontWeight: '800' }}>
                {activeRide?.status || currentBooking?.status || vehicleType} • {activeQuote ? formatPaise(activeQuote.totalPaise) : ''}
              </Text>
              <Text style={{ color: colors.textMutedHex, fontSize: 11, marginTop: 2 }} numberOfLines={1}>
                {pickup?.name} → {drop?.name}{routeMeta ? ` • ${(routeMeta.distanceMeters / 1000).toFixed(1)} km` : ''}
              </Text>
            </View>
            <Button title={t('ride.expandBtn')} size="sm" variant="neon" fullWidth={false} onPress={() => setIsSheetMinimized(false)} />
          </Pressable>
        ) : (
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: spacing[4], paddingBottom: spacing[6] }}>
            {currentBooking ? (
              <RideStatusSheet
                currentBooking={currentBooking}
                dispatchStatus={dispatchStatus}
                activeRide={activeRide}
                captainLocation={captainLocation}
                scheduledStatus={scheduledStatus}
                socketStatus={socketStatus}
                isSyncing={isSyncing}
                syncError={syncError}
                cancelError={cancelError}
                pickupCoordinates={pickup?.coordinates}
                onSync={syncActiveState}
                onRetrySearch={retrySearch}
                onOpenCancel={() => setShowCancelDialog(true)}
                onResetBooking={resetBooking}
              />
            ) : !drop ? (
              <View>
                <Pressable
                  onPress={() => navigation.navigate('PlaceSelect', { target: 'drop' })}
                  accessibilityRole="button"
                  accessibilityLabel={t('booking.whereTo')}
                  style={[styles.searchBar, { backgroundColor: colors.input, borderColor: colors.primary, borderRadius: radius.xl }]}
                >
                  <Search size={20} color={colors.primary} strokeWidth={2.4} />
                  <Text style={[styles.searchBarText, { color: colors.textMutedHex }]}>{t('booking.whereTo')}</Text>
                </Pressable>

                <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                  <Pressable onPress={() => setMapSelectTarget('drop')} style={[styles.mapSelectBtn, { backgroundColor: colors.surfaceRaised, borderColor: colors.primary }]}>
                    <MapPin size={14} color={colors.primary} />
                    <Text style={{ fontSize: 12, fontWeight: '700', color: colors.text, marginLeft: 4 }}>Set Drop on Map</Text>
                  </Pressable>
                  <Pressable onPress={() => setMapSelectTarget('pickup')} style={[styles.mapSelectBtn, { backgroundColor: colors.surfaceRaised, borderColor: colors.border }]}>
                    <MapPin size={14} color={colors.warning} />
                    <Text style={{ fontSize: 12, fontWeight: '700', color: colors.text, marginLeft: 4 }}>Set Pickup on Map</Text>
                  </Pressable>
                </View>

                <Text style={[styles.sheetSectionTitle, { color: colors.textMutedHex }]}>{t('booking.recentLocations')}</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 4 }}>
                  {MUMBAI_LOCATIONS.slice(0, 6).map((loc) => (
                    <Pressable
                      key={loc.id}
                      onPress={() => setDrop(loc)}
                      style={[styles.quickChip, { backgroundColor: colors.surfaceRaised, borderColor: colors.border, borderRadius: radius.full }]}
                    >
                      <MapPin size={13} color={colors.primary} />
                      <Text style={[styles.quickChipText, { color: colors.text }]}>{loc.name.split('(')[0].trim()}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            ) : (
              <View>
                <Pressable
                  onPress={() => navigation.navigate('PlaceSelect', { target: 'drop' })}
                  style={[styles.routePill, { backgroundColor: colors.surfaceRaised, borderColor: colors.border, borderRadius: radius.lg }]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 11, color: colors.primary, fontWeight: '800' }}>PICKUP: {pickup?.name}</Text>
                    <Text style={{ fontSize: 13, color: colors.text, fontWeight: '700', marginTop: 2 }}>DROP: {drop?.name}</Text>
                    {routeMeta && (
                      <Text style={{ fontSize: 11, color: colors.textMutedHex, marginTop: 3, fontWeight: '600' }}>
                        {(routeMeta.distanceMeters / 1000).toFixed(1)} km (~{Math.round(routeMeta.durationSeconds / 60)} mins)
                      </Text>
                    )}
                  </View>
                  <ArrowRight size={18} color={colors.primary} />
                </Pressable>

                <VehicleSelector selectedType={vehicleType} quotes={quotes} isLoading={isLoadingQuotes} onSelectType={setVehicleType} />

                <View style={[styles.modeToggle, { backgroundColor: colors.surfaceRaised, borderRadius: radius.full }]}>
                  <Pressable onPress={() => { setMode('INSTANT'); setScheduledFor(null); }} style={[styles.modeBtn, mode === 'INSTANT' && { backgroundColor: colors.primary, borderRadius: radius.full }]}>
                    <Zap size={14} color={mode === 'INSTANT' ? colors.primaryForeground : colors.text} />
                    <Text style={[styles.modeBtnText, { color: mode === 'INSTANT' ? colors.primaryForeground : colors.text }]}>{t('booking.instant')}</Text>
                  </Pressable>
                  <Pressable onPress={() => setMode('SCHEDULED')} style={[styles.modeBtn, mode === 'SCHEDULED' && { backgroundColor: colors.primary, borderRadius: radius.full }]}>
                    <Clock size={14} color={mode === 'SCHEDULED' ? colors.primaryForeground : colors.text} />
                    <Text style={[styles.modeBtnText, { color: mode === 'SCHEDULED' ? colors.primaryForeground : colors.text }]}>{t('booking.scheduled')}</Text>
                  </Pressable>
                </View>

                {isScheduled && <ScheduleTimePicker scheduledFor={scheduledFor} onSelectTime={setScheduledFor} />}
                {bookingError && <Toast message={bookingError} variant="error" style={{ marginVertical: 8 }} />}

                <Button
                  testID="book-action-button"
                  accessibilityLabel="Book Instant Vrumm"
                  title={getButtonTitle()}
                  variant="neon"
                  size="lg"
                  icon={Zap}
                  loading={isCreatingBooking}
                  onPress={createBooking}
                  style={{ marginTop: 10 }}
                />
              </View>
            )}
          </ScrollView>
        )}
      </View>

      <CancelRideDialog
        visible={showCancelDialog}
        cancellationFeePaise={cancellationFeePaise}
        isSubmitting={isCancelling}
        onConfirm={handleConfirmCancel}
        onCancel={() => setShowCancelDialog(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  topBarSafe: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  onlinePill: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 6, borderWidth: 1.2 },
  liveDot: { width: 6, height: 6, borderRadius: 3, marginRight: 6 },
  onlineText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.5 },
  profileBtn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  mapPromptBanner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: 16, marginTop: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1 },
  bottomSheet: { position: 'absolute', bottom: 0, left: 0, right: 0, maxHeight: '64%', borderTopWidth: 1.5, elevation: 12, zIndex: 20 },
  bottomSheetMinimized: { maxHeight: 110, paddingBottom: 10 },
  sheetHandleWrap: { alignItems: 'center', paddingTop: 8, paddingBottom: 4 },
  sheetHandle: { width: 40, height: 4, borderRadius: 2 },
  minimizeToggleRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  minimizedBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10 },
  mapSelectBtn: { flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 8, borderRadius: 8, borderWidth: 1 },
  searchBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, height: 52, borderWidth: 1.5, marginTop: 4 },
  searchBarText: { marginLeft: 12, fontSize: 15, fontWeight: '600' },
  sheetSectionTitle: { fontSize: 11, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase', marginTop: 14, marginBottom: 8 },
  quickChip: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10, borderWidth: 1, gap: 6 },
  quickChipText: { fontSize: 12, fontWeight: '600' },
  routePill: { flexDirection: 'row', alignItems: 'center', padding: 12, borderWidth: 1 },
  modeToggle: { flexDirection: 'row', padding: 3, marginVertical: 8 },
  modeBtn: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  modeBtnText: { fontSize: 13, fontWeight: '700' },
});

export default HomeScreen;
