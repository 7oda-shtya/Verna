import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Modal, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import BackIcon from '../components/BackIcon';
import { useDispatch, useSelector } from 'react-redux';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import TripRouteMap from '../../client/components/map/TripRouteMap';
import MapControlButton from '../components/MapControlButton';
import useMapControlsTop from '../hooks/useMapControlsTop';
import useTrackParty from '../../client/hooks/useTrackParty';
import useLiveLocation from '../../client/hooks/useLiveLocation';
import { useTheme } from '../../theme/useTheme';
import client from '../../api/client';
import { cancelTrip } from '../../redux/slices/client/tripSlice';
import { updateClientInfo } from '../../redux/slices/client/authSlice';
import { cancelBookedTripRequest, endTripRequest, startTripRequest } from '../../api/driver.api';
import { clearActiveTrip, setActiveTrip } from '../../redux/slices/driver/tripSlice';

const STATUS_LABELS = {
  PENDING: 'جاري البحث عن سائق',
  BOOKED: 'السائق في الطريق إليك',
  ONGOING: 'السائق في الطريق إليك',
  STARTED: 'الرحلة بدأت',
  COMPLETED: 'وصلت إلى وجهتك',
  CANCELLED: 'تم إلغاء الرحلة',
};
const DRIVER_STATUS_LABELS = {
  ...STATUS_LABELS,
  BOOKED: 'توجه لنقطة الاستلام',
  STARTED: 'الرحلة جارية',
};

export default function TripTrackingScreen({ route, navigation }) {
  const routeTrip = route.params?.trip;
  const dispatch = useDispatch();
  const isDriver = useSelector(state => state.auth.role) === 'DRIVER';
  const currentUserId = useSelector(state => state.auth?.id);
  const currentClientTrip = useSelector(state => state.trip?.currentTrip);
  const trip = !isDriver && currentClientTrip?.id === routeTrip?.id ? currentClientTrip : routeTrip;
  const tripId = trip?.id;
  const insets = useSafeAreaInsets();
  const mapControlsTop = useMapControlsTop();
  const { theme } = useTheme();
  const { colors, shadows: elevation } = theme;
  const [localStatus, setLocalStatus] = useState(null);
  const status = String(localStatus || trip.status || '').toUpperCase();
  const trackingEnabled = ['BOOKED', 'STARTED'].includes(status);
  const { partyLocation: trackedPartyLocation, error: trackingError } = useTrackParty(tripId, trackingEnabled, currentUserId);
  const partyLocation = trackedPartyLocation?.userId && trackedPartyLocation.userId === currentUserId
    ? null
    : trackedPartyLocation;
  const { location, error: locationError } = useLiveLocation(
    tripId,
    trackingEnabled,
    isDriver,
  );
  const [cancelModalVisible, setCancelModalVisible] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [startingTrip, setStartingTrip] = useState(false);
  const [endingTrip, setEndingTrip] = useState(false);
  const [cashOverride, setCashOverride] = useState(null);
  const [actionError, setActionError] = useState('');
  const [lifecycleAction, setLifecycleAction] = useState(null);
  const routedRatingTripRef = useRef(null);

  useEffect(() => {
    if (isDriver || !routeTrip?.id || currentClientTrip?.id !== routeTrip.id) return;
    navigation.setParams({ trip: currentClientTrip });
  }, [currentClientTrip, isDriver, navigation, routeTrip?.id]);

  const details = useMemo(() => {
    const driver = isDriver ? (trip.client || {}) : (trip.driver || {});
    const car = isDriver ? {} : (driver.car || trip.car || {});
    return {
      name: driver.name || (isDriver ? 'بيانات العميل غير متاحة' : trip.driverName || 'بيانات السائق غير متاحة'),
      avatar: driver.avatar || trip.driverAvatar || trip.clientAvatar,
      rating: driver.avgRating ?? (isDriver ? trip.clientRating : trip.driverRating) ?? trip.rate,
      carModel: typeof car === 'string' ? car : car.model,
      plateNumber: typeof car === 'string' ? trip.plateNumber : car.plateNumber,
      phone: driver.phone || (isDriver ? trip.clientPhone : trip.driverPhone),
      eta: trip.eta || trip.timeToReach || trip.offer?.timeToReach,
    };
  }, [isDriver, trip]);

  const statusLabel = (isDriver ? DRIVER_STATUS_LABELS : STATUS_LABELS)[status] || 'جاري تحديث حالة الرحلة';
  const visibleError = actionError || trackingError || locationError;

  useEffect(() => {
    if (status !== 'COMPLETED' || !trip?.id || routedRatingTripRef.current === trip.id) return;
    routedRatingTripRef.current = trip.id;
    navigation.navigate('TripRating', { trip, mode: 'rating' });
  }, [navigation, status, trip]);

  const callDriver = async () => {
    if (!details.phone) {
      setActionError(isDriver ? 'رقم هاتف العميل غير متاح حاليًا' : 'رقم هاتف السائق غير متاح حاليًا');
      return;
    }
    try {
      await Linking.openURL(`tel:${details.phone}`);
    } catch {
      setActionError('تعذر فتح تطبيق الاتصال');
    }
  };

  const openExternalNavigation = async () => {
    const lat = Number(trip.endLat);
    const lng = Number(trip.endLng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      setActionError('إحداثيات الوجهة غير متاحة حاليًا');
      return;
    }
    try {
      await Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`);
    } catch {
      setActionError('تعذر فتح تطبيق الملاحة');
    }
  };

  const confirmStartTrip = async () => {
    try {
      setStartingTrip(true);
      setActionError('');
      await startTripRequest(trip.id);
      setLocalStatus('STARTED');
    } catch (error) {
      setActionError(error.response?.data?.message || 'تعذر بدء الرحلة حاليًا');
    } finally {
      setStartingTrip(false);
    }
  };

  const finishEndTrip = () => {
    setLocalStatus('COMPLETED');
    if (isDriver) dispatch(setActiveTrip({ ...trip, status: 'COMPLETED' }));
    setCashOverride(null);
  };

  const confirmLifecycleAction = () => {
    const action = lifecycleAction;
    setLifecycleAction(null);
    if (action === 'start') confirmStartTrip();
    if (action === 'end') confirmEndTrip();
  };

  const confirmEndTrip = async () => {
    try {
      setEndingTrip(true);
      setActionError('');
      await endTripRequest(trip.id);
      finishEndTrip();
    } catch (error) {
      if (error.response?.data?.field === 'INSUFFICIENT_WALLET_BALANCE') {
        setCashOverride(error.response.data.details || {});
      } else {
        setActionError(error.response?.data?.message || 'تعذر إنهاء الرحلة حاليًا');
      }
    } finally {
      setEndingTrip(false);
    }
  };

  const confirmCashOverride = async () => {
    try {
      setEndingTrip(true);
      setActionError('');
      await endTripRequest(trip.id, 'CASH');
      finishEndTrip();
    } catch (error) {
      setCashOverride(null);
      setActionError(error.response?.data?.message || 'تعذر إنهاء الرحلة حاليًا');
    } finally {
      setEndingTrip(false);
    }
  };

  const confirmCancellation = async () => {
    try {
      setCancelling(true);
      setActionError('');
      if (isDriver) {
        await cancelBookedTripRequest(trip.id);
        setLocalStatus('CANCELLED');
        setCancelModalVisible(false);
        navigation.reset({ index: 0, routes: [{ name: 'DriverTabs' }] });
        dispatch(clearActiveTrip());
        return;
      }
      const response = await client.patch(`/client/trips/${trip.id}/cancel`);
      if (response.data?.data?.ban) dispatch(updateClientInfo(response.data.data.ban));
      setLocalStatus('CANCELLED');
      dispatch(cancelTrip());
      setCancelModalVisible(false);
      navigation.navigate('ClientTabs');
    } catch (error) {
      setCancelModalVisible(false);
      setActionError(error.response?.data?.message || 'تعذر إلغاء الرحلة حاليًا');
    } finally {
      setCancelling(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <TripRouteMap
        startPin={{ lat: trip.startLat, lng: trip.startLng }}
        endPin={{ lat: trip.endLat, lng: trip.endLng }}
        routeCoordinates={trip.route?.coordinates || []}
        controlsTop={mapControlsTop}
        userLocation={location?.coords && {
          lat: location.coords.latitude,
          lng: location.coords.longitude,
          timestamp: location.timestamp,
          label: 'أنا',
        }}
        partyLocation={trackingEnabled ? partyLocation : null}
        partyLabel={`${isDriver ? 'العميل' : 'السائق'}: ${details.name}`}
        partyAvatar={details.avatar}
        driverLocation={isDriver
          ? (location?.coords && { lat: location.coords.latitude, lng: location.coords.longitude })
          : partyLocation}
        showRouteDeviation={trackingEnabled}
      />

      <View
        style={{
          position: 'absolute',
          top: mapControlsTop,
          start: 12,
          end: 12,
          gap: 8,
        }}>
        <View style={{ height: 44, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <MapControlButton onPress={() => navigation.goBack()} accessibilityLabel='رجوع'>
            <BackIcon size={20} color={colors.textPrimary} />
          </MapControlButton>
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.overlay, borderRadius: 18, height: 44, paddingHorizontal: 12, ...elevation.floating }}>
            <Text numberOfLines={1} style={{ color: colors.textPrimary, fontWeight: '800', textAlign: 'center' }}>{statusLabel}</Text>
          </View>
          <View pointerEvents='none' style={{ width: 44, height: 44 }} />
        </View>
        {visibleError ? (
          <Pressable
            onPress={() => setActionError('')}
            style={{ width: '100%', flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.surfaceElevated, borderColor: colors.error, borderWidth: 1, borderRadius: 14, padding: 11, ...elevation.card }}>
            <Ionicons name='warning-outline' size={19} color={colors.error} />
            <Text style={{ flex: 1, color: colors.error, textAlign: 'right', fontSize: 13 }}>{visibleError}</Text>
            <Ionicons name='close' size={17} color={colors.textSecondary} />
          </Pressable>
        ) : null}
      </View>

      <View
        style={{
          position: 'absolute',
          start: 12,
          end: 12,
          bottom: Math.max(insets.bottom, 10),
          padding: 18,
          gap: 14,
          backgroundColor: colors.overlay,
          borderColor: colors.border,
          borderWidth: theme.borderWidths.subtle,
          borderRadius: 24,
          ...elevation.floating,
        }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1, alignItems: 'flex-end' }}>
            <Text style={{ color: colors.textSecondary, fontSize: 11, fontWeight: '700' }}>{isDriver ? 'العميل' : 'السائق'}</Text>
            <Text style={{ color: colors.textPrimary, fontSize: 18, fontWeight: '800' }}>{details.name}</Text>
            <Text style={{ color: colors.textSecondary, marginTop: 3 }}>
              {details.rating != null ? `★ ${Number(details.rating).toFixed(1)}` : 'التقييم غير متاح'}
            </Text>
          </View>
          {details.eta ? (
            <View style={{ backgroundColor: colors.primaryMuted, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 }}>
              <Text style={{ color: colors.primary, fontWeight: '800' }}>الوصول خلال {details.eta}</Text>
            </View>
          ) : null}
        </View>

        <View style={{ flexDirection: 'row', gap: 10 }}>
          {isDriver ? (
            <View style={{ flex: 1, backgroundColor: colors.surfaceElevated, borderRadius: 14, padding: 11, gap: 5 }}>
              <Text style={{ color: colors.textSecondary, fontSize: 11, textAlign: 'right' }}>نقطة الاستلام</Text>
              <Text style={{ color: colors.textPrimary, fontWeight: '700', textAlign: 'right' }}>{trip.startName || 'غير متاحة'}</Text>
              <Text style={{ color: colors.textSecondary, fontSize: 11, textAlign: 'right', marginTop: 3 }}>الوجهة</Text>
              <Text style={{ color: colors.textPrimary, fontWeight: '700', textAlign: 'right' }}>{trip.endName || 'غير متاحة'}</Text>
            </View>
          ) : (
            <>
              <View style={{ flex: 1, backgroundColor: colors.surfaceElevated, borderRadius: 14, padding: 11 }}>
                <Text style={{ color: colors.textSecondary, fontSize: 11, textAlign: 'right' }}>نوع العربية</Text>
                <Text style={{ color: colors.textPrimary, fontWeight: '700', textAlign: 'right', marginTop: 3 }}>{details.carModel || 'غير متاح'}</Text>
              </View>
              <View style={{ flex: 1, backgroundColor: colors.surfaceElevated, borderRadius: 14, padding: 11 }}>
                <Text style={{ color: colors.textSecondary, fontSize: 11, textAlign: 'right' }}>رقم اللوحة</Text>
                <Text style={{ color: colors.textPrimary, fontWeight: '700', textAlign: 'right', marginTop: 3 }}>{details.plateNumber || 'غير متاح'}</Text>
              </View>
            </>
          )}
        </View>

        {Number(trip.ridersCount ?? trip.passengerCount ?? 1) > 0 ? (
          <View style={{ backgroundColor: colors.warningMuted, borderRadius: 14, padding: 11, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Ionicons name='people-outline' size={16} color={colors.warning} />
            <Text style={{ color: colors.warning, fontWeight: '700', textAlign: 'right', flex: 1 }}>
              {Number(trip.ridersCount ?? trip.passengerCount ?? 1) > 1 ? 'رحلة مشتركة — ' : 'عدد الركاب: '}
              {trip.ridersCount ?? trip.passengerCount ?? 1} {Number(trip.ridersCount ?? trip.passengerCount ?? 1) === 1 ? 'راكب' : 'ركاب'}
            </Text>
          </View>
        ) : null}

        {!isDriver ? (
          <View style={{ backgroundColor: trip.appliedCoupon ? colors.primaryMuted : colors.surfaceElevated, borderRadius: 14, padding: 11 }}>
            <Text style={{ color: trip.appliedCoupon ? colors.success : colors.textSecondary, fontSize: 11, textAlign: 'right' }}>تكلفة الرحلة</Text>
            <Text style={{ color: trip.appliedCoupon ? colors.success : colors.textPrimary, fontWeight: '800', textAlign: 'right', marginTop: 3 }}>
              {trip.appliedCoupon?.type === 'FREE_RIDE'
                ? 'رحلة مجانية — كوبون خاص'
                : trip.appliedCoupon?.type === 'FIXED_AMOUNT'
                  ? `${trip.price ?? 0} ج.م — بعد خصم كوبون`
                  : `${trip.price ?? 0} ج.م`}
            </Text>
          </View>
        ) : null}
        {isDriver ? (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1, backgroundColor: colors.primaryMuted, borderRadius: 14, padding: 11 }}>
              <Text style={{ color: colors.textSecondary, fontSize: 11, textAlign: 'right' }}>قيمة الرحلة</Text>
              <Text style={{ color: colors.primary, fontWeight: '800', textAlign: 'right', marginTop: 3 }}>{trip.price ?? 0} ج.م</Text>
            </View>
            <View style={{ flex: 1, backgroundColor: colors.surfaceElevated, borderRadius: 14, padding: 11 }}>
              <Text style={{ color: colors.textSecondary, fontSize: 11, textAlign: 'right' }}>طريقة الدفع</Text>
              <Text style={{ color: colors.textPrimary, fontWeight: '700', textAlign: 'right', marginTop: 3 }}>{trip.paymentMethod === 'WALLET' ? 'المحفظة' : 'نقدًا'}</Text>
            </View>
          </View>
        ) : null}

        <View style={{ flexDirection: 'row', gap: 10 }}>
          {isDriver ? (
            <Pressable onPress={openExternalNavigation} style={{ flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderRadius: 15, backgroundColor: colors.primary }}>
              <Ionicons name='navigate' size={18} color={colors.onPrimary} />
              <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>الملاحة</Text>
            </Pressable>
          ) : null}
          <Pressable onPress={callDriver} style={{ flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderRadius: 15, backgroundColor: colors.primary }}>
            <Ionicons name='call' size={18} color={colors.onPrimary} />
            <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>{isDriver ? 'اتصال بالعميل' : 'اتصال بالسائق'}</Text>
          </Pressable>
          <Pressable onPress={() => navigation.navigate('TripChat', { tripId: trip.id })} style={{ flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderRadius: 15, backgroundColor: colors.surfaceElevated, borderColor: colors.border, borderWidth: 1 }}>
            <Ionicons name='chatbubble-ellipses-outline' size={18} color={colors.primary} />
            <Text style={{ color: colors.textPrimary, fontWeight: '800' }}>شات</Text>
          </Pressable>
        </View>

        {!isDriver && !['STARTED', 'COMPLETED', 'CANCELLED'].includes(status) ? (
          <Pressable onPress={() => setCancelModalVisible(true)} style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: colors.error, fontWeight: '700' }}>إلغاء الرحلة</Text>
          </Pressable>
        ) : null}
        {isDriver && status === 'BOOKED' ? (
          <Pressable disabled={startingTrip} onPress={() => setLifecycleAction('start')} style={{ minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 15, backgroundColor: colors.primary, opacity: startingTrip ? 0.65 : 1 }}>
            {startingTrip ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>بدء الرحلة</Text>}
          </Pressable>
        ) : null}
        {isDriver && status === 'STARTED' ? (
          <Pressable disabled={endingTrip} onPress={() => setLifecycleAction('end')} style={{ minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 15, backgroundColor: colors.success, opacity: endingTrip ? 0.65 : 1 }}>
            {endingTrip ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>إنهاء الرحلة</Text>}
          </Pressable>
        ) : null}
        {isDriver && status === 'BOOKED' ? (
          <Pressable onPress={() => setCancelModalVisible(true)} style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: colors.error, fontWeight: '700' }}>إلغاء الرحلة</Text>
          </Pressable>
        ) : null}
        {isDriver && cashOverride ? (
          <View style={{ gap: 8, padding: 12, borderRadius: 14, backgroundColor: colors.errorMuted, borderColor: colors.error, borderWidth: 1 }}>
            <Text style={{ color: colors.error, textAlign: 'right', fontSize: 13, lineHeight: 19 }}>
              رصيد العميل في المحفظة غير كافٍ ({cashOverride.walletBalance ?? 0} من {cashOverride.price ?? trip.price}). يمكنك تحصيل المبلغ نقدًا بدلاً من ذلك.
            </Text>
            <Pressable disabled={endingTrip} onPress={confirmCashOverride} style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: colors.error, opacity: endingTrip ? 0.65 : 1 }}>
              {endingTrip ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>تحصيل نقدي وإنهاء الرحلة</Text>}
            </Pressable>
            <Pressable disabled={endingTrip} onPress={() => setCashOverride(null)}><Text style={{ color: colors.textMuted, textAlign: 'center' }}>رجوع</Text></Pressable>
          </View>
        ) : null}
      </View>

      <Modal transparent visible={cancelModalVisible} animationType='fade' onRequestClose={() => setCancelModalVisible(false)}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: colors.backdrop }}>
          <View style={{ width: '100%', maxWidth: 420, padding: 20, gap: 16, ...theme.components.modal }}>
            <Text style={{ color: colors.textPrimary, textAlign: 'center', fontSize: 19, fontWeight: '800' }}>إلغاء الرحلة؟</Text>
            <Text style={{ color: colors.textSecondary, textAlign: 'center', lineHeight: 21 }}>
              {isDriver ? 'إلغاء الرحلة بعد الحجز بيأثر على تقييمك' : 'الإلغاء المتكرر بيأثر على تقييمك وممكن يوقف حسابك مؤقتًا'}
            </Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Pressable disabled={cancelling} onPress={confirmCancellation} style={{ flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: colors.error, opacity: cancelling ? 0.65 : 1 }}>
                {cancelling ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>تأكيد الإلغاء</Text>}
              </Pressable>
              <Pressable disabled={cancelling} onPress={() => setCancelModalVisible(false)} style={{ flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: colors.surfaceElevated }}>
                <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>رجوع</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal transparent visible={Boolean(lifecycleAction)} animationType='fade' onRequestClose={() => setLifecycleAction(null)}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: colors.backdrop }}>
          <View style={{ width: '100%', maxWidth: 420, padding: 20, gap: 16, ...theme.components.modal }}>
            <Text style={{ color: colors.textPrimary, textAlign: 'center', fontSize: 19, fontWeight: '800' }}>
              {lifecycleAction === 'start' ? 'بدء الرحلة؟' : 'إنهاء الرحلة؟'}
            </Text>
            <Text style={{ color: colors.textSecondary, textAlign: 'center', lineHeight: 21 }}>
              {lifecycleAction === 'start' ? 'هل وصلت إلى نقطة الاستلام ومستعد لبدء الرحلة؟' : 'تأكد من وصول العميل إلى وجهته قبل إنهاء الرحلة.'}
            </Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Pressable disabled={startingTrip || endingTrip} onPress={confirmLifecycleAction} style={{ flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: colors.primary }}>
                <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>تأكيد</Text>
              </Pressable>
              <Pressable disabled={startingTrip || endingTrip} onPress={() => setLifecycleAction(null)} style={{ flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: colors.surfaceElevated }}>
                <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>رجوع</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
