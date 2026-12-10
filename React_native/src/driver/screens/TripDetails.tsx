import React, { useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useDispatch, useSelector } from 'react-redux';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import BackIcon from '../../shared/components/BackIcon';
import TripRouteMap from '../../client/components/map/TripRouteMap';
import MapControlButton from '../../shared/components/MapControlButton';
import useMapControlsTop from '../../shared/hooks/useMapControlsTop';
import { useTheme } from '../../theme/useTheme';
import { cancelOffer, makeOffer, updateOffer } from '../../redux/slices/driver/tripSlice';
import { respondToOfferRequest } from '../../api/driver.api';
import useTrackParty from '../../client/hooks/useTrackParty';
import useLiveLocation from '../../client/hooks/useLiveLocation';
import AppTextField from '../../shared/components/AppTextField';
import KeyboardScreen from '../../shared/components/KeyboardScreen';
import KeyboardStickyCard from '../../shared/components/KeyboardStickyCard';

export default function TripDetails() {
  const dispatch = useDispatch<any>();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const trip = route.params?.trip;
  const openedFromMyOffers = route.params?.origin === 'MyOffers' || route.params?.source === 'MyOffers';
  const insets = useSafeAreaInsets();
  const mapControlsTop = useMapControlsTop();
  const { theme } = useTheme();
  const { colors } = theme;

  const [price, setPrice] = useState('');
  const [timeToReach, setTimeToReach] = useState('');
  const timeToReachRef = useRef<{ focus: () => void } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ price?: string; timeToReach?: string }>({});
  const submitLockRef = useRef(false);
  const [offerId, setOfferId] = useState<string | null>(null);
  const savedOffer = useSelector((state: any) => state.trip.offers.find((offer: any) => offer.id === offerId));
  const counterPrice = savedOffer?.counterPrice ?? null;
  const offerStatusLabel = savedOffer?.status === 'ACCEPTED'
    ? 'مقبول'
    : savedOffer?.status === 'REJECTED'
      ? 'مرفوض'
      : savedOffer?.status === 'CANCELLED'
        ? 'ملغي'
        : 'بانتظار الرد';
  const offerStatusColor = savedOffer?.status === 'REJECTED' ? colors.error : colors.success;
  const { partyLocation, error: trackingError } = useTrackParty(trip?.id, Boolean(offerId));
  const { location, error: locationError } = useLiveLocation(trip?.id, Boolean(offerId), true);

  const validPrice = Number.isFinite(Number(price)) && Number(price) > 0;
  const validTimeToReach = timeToReach.trim().length > 0;
  const canSubmit = validPrice && validTimeToReach;

  const validateOffer = () => {
    const nextErrors: { price?: string; timeToReach?: string } = {};
    if (!price.trim()) nextErrors.price = 'أدخل سعر العرض';
    else if (!validPrice) nextErrors.price = 'أدخل سعرًا صحيحًا أكبر من صفر';
    if (!validTimeToReach) nextErrors.timeToReach = 'أدخل الوقت المتوقع للوصول';
    setFieldErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const submitOffer = async () => {
    if (submitLockRef.current || offerId) return;
    Keyboard.dismiss();
    if (!validateOffer()) return;
    submitLockRef.current = true;
    try {
      setSubmitting(true);
      setError('');
      const result = await (dispatch as any)(makeOffer({ tripId: trip.id, price: Number(price), timeToReach: timeToReach.trim() })).unwrap();
      setOfferId(result.offer.id);
      navigation.navigate('DriverTabs', {
        screen: openedFromMyOffers ? 'MyOffers' : 'Home',
        params: { toast: 'تم إرسال عرضك' },
      });
    } catch (requestError: any) {
      setError(requestError?.message || 'تعذر إرسال العرض حاليًا');
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const respondToCounter = async (accept: boolean) => {
    if (!offerId) return;
    try {
      setSubmitting(true);
      const response = await respondToOfferRequest(offerId, accept);
      dispatch(updateOffer(response.data.data));
      if (accept) setPrice(String(response.data.data.price));
    } catch (requestError: any) {
      setError(requestError?.response?.data?.message || 'تعذر الرد على اقتراح السعر');
    } finally {
      setSubmitting(false);
    }
  };

  const cancelSentOffer = async () => {
    if (!offerId) return;
    try {
      setSubmitting(true);
      setError('');
      await dispatch(cancelOffer(offerId)).unwrap();
    } catch (requestError: any) {
      setError(requestError?.message || 'تعذر إلغاء العرض حاليًا');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <TripRouteMap
        startPin={Number.isFinite(trip.startLat) && Number.isFinite(trip.startLng) ? { lat: trip.startLat, lng: trip.startLng } : undefined}
        endPin={Number.isFinite(trip.endLat) && Number.isFinite(trip.endLng) ? { lat: trip.endLat, lng: trip.endLng } : undefined}
        waypoints={Array.isArray(trip.waypoints) ? trip.waypoints : []}
        routeCoordinates={trip.route?.coordinates || []}
        onMapPress={() => {}}
        tourId={undefined}
        userLocation={(location as any)?.coords && { lat: (location as any).coords.latitude, lng: (location as any).coords.longitude }}
        driverLocation={(location as any)?.coords && { lat: (location as any).coords.latitude, lng: (location as any).coords.longitude }}
        partyLocation={partyLocation}
        controlsTop={mapControlsTop}
      />

      <MapControlButton
        onPress={() => navigation.goBack()}
        accessibilityLabel='رجوع'
        style={{ position: 'absolute', top: mapControlsTop, start: 12 }}>
        <BackIcon size={20} color={colors.textPrimary} />
      </MapControlButton>

      <KeyboardScreen
        style={{ position: 'absolute', start: 12, end: 12, bottom: Math.max(insets.bottom, 10), maxHeight: '78%' }}
        contentContainerStyle={{ justifyContent: 'flex-end' }}
        keyboardShouldPersistTaps='handled'
        showsVerticalScrollIndicator={false}>
        <View style={{
          padding: 18,
          gap: 12,
          backgroundColor: colors.overlay,
          borderColor: colors.border,
          borderWidth: theme.borderWidths.subtle,
          borderTopLeftRadius: 24,
          borderTopRightRadius: 24,
          ...theme.shadows.floating,
        }}>
        <Text style={{ color: colors.textPrimary, fontWeight: '800', fontSize: 16, textAlign: 'right' }}>
          {trip.startName || 'نقطة البداية'} ← {trip.endName || 'الوجهة'}
        </Text>
        <Text style={{ color: colors.textSecondary, textAlign: 'right' }}>عدد الركاب: {trip.ridersCount || 1}</Text>
        {trip.customerNote ? <Text style={{ color: colors.textSecondary, textAlign: 'right' }}>{trip.customerNote}</Text> : null}
        {trip.route?.distanceKm ? (
          <Text style={{ color: colors.textSecondary, textAlign: 'right' }}>
            المسافة: {Number(trip.route.distanceKm).toFixed(1)} كم
            {trip.route?.durationMin ? ` — ${Math.round(trip.route.durationMin)} دقيقة` : ''}
          </Text>
        ) : null}

        {error || trackingError || locationError ? <Text style={{ color: colors.error, textAlign: 'right' }}>{error || trackingError || locationError}</Text> : null}
        {offerId ? (
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ color: offerStatusColor, textAlign: 'right' }}>
              عرضك: {savedOffer?.price ?? price} ج.م · {offerStatusLabel}
            </Text>
            {savedOffer?.status === 'PENDING' ? (
              <Pressable disabled={submitting} onPress={cancelSentOffer} style={{ padding: 8, opacity: submitting ? 0.6 : 1 }}>
                <Text style={{ color: colors.error, fontWeight: '700' }}>إلغاء العرض</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {counterPrice != null ? (
          <View style={{ gap: 8 }}>
            <Text style={{ color: colors.textPrimary, textAlign: 'right' }}>العميل يقترح {counterPrice} ج.م</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Pressable disabled={submitting} onPress={() => respondToCounter(true)} style={{ flex: 1, alignItems: 'center', padding: 11, borderRadius: 12, backgroundColor: colors.success }}>
                <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>قبول السعر</Text>
              </Pressable>
              <Pressable disabled={submitting} onPress={() => respondToCounter(false)} style={{ flex: 1, alignItems: 'center', padding: 11, borderRadius: 12, backgroundColor: colors.error }}>
                <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>رفض السعر</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        </View>

        <KeyboardStickyCard
          cardStyle={{
            padding: 18,
            gap: 12,
            backgroundColor: colors.overlay,
            borderColor: colors.border,
            borderWidth: theme.borderWidths.subtle,
            borderRadius: 24,
            ...theme.shadows.floating,
          }}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <AppTextField
            kind='amount'
            value={price}
            onChangeText={value => {
              setPrice(value);
              if (fieldErrors.price) {
                const amount = Number(value);
                setFieldErrors(current => ({
                  ...current,
                  price: !value.trim() ? 'أدخل سعر العرض' : Number.isFinite(amount) && amount > 0 ? undefined : 'أدخل سعرًا صحيحًا أكبر من صفر',
                }));
              }
            }}
            placeholder='السعر'
            label='السعر'
            error={fieldErrors.price}
            containerStyle={{ flex: 1 }}
            returnKeyType='next'
            onSubmitEditing={() => timeToReachRef.current?.focus()}
          />
          <AppTextField
            kind='text'
            value={timeToReach}
            inputRef={(ref: { focus: () => void } | null) => { timeToReachRef.current = ref; }}
            onChangeText={value => {
              setTimeToReach(value);
              if (fieldErrors.timeToReach) setFieldErrors(current => ({
                ...current,
                timeToReach: value.trim() ? undefined : 'أدخل الوقت المتوقع للوصول',
              }));
            }}
            placeholder='وقت الوصول'
            label='وقت الوصول'
            error={fieldErrors.timeToReach}
            containerStyle={{ flex: 1 }}
            returnKeyType='done'
          />
        </View>

        <Pressable
          disabled={submitting || Boolean(offerId)}
          onPress={submitOffer}
          style={{ alignItems: 'center', padding: 13, borderRadius: 12, backgroundColor: colors.primary, opacity: submitting || !canSubmit || offerId ? 0.55 : 1 }}>
          {submitting ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>إرسال العرض</Text>}
        </Pressable>
        </KeyboardStickyCard>
      </KeyboardScreen>
    </View>
  );
}
