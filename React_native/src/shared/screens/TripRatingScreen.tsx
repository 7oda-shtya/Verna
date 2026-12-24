import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Keyboard, Pressable, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useDispatch, useSelector } from 'react-redux';
import { Ionicons } from '@expo/vector-icons';
import BackIcon from '../components/BackIcon';
import AppTextField from '../components/AppTextField';
import KeyboardScreen from '../components/KeyboardScreen';
import KeyboardStickyCard from '../components/KeyboardStickyCard';
import { useTheme } from '../../theme/useTheme';
import client from '../../api/client';
import { clearCurrentTrip } from '../../redux/slices/client/tripSlice';
import { clearActiveTrip } from '../../redux/slices/driver/tripSlice';

const REPORT_REASONS = ['سلوك غير لائق', 'مشكلة في القيادة', 'مشكلة في السيارة', 'مشكلة أخرى'];
const STATUS_LABELS: Record<string, string> = {
  COMPLETED: 'مكتملة',
  STARTED: 'جارية',
  BOOKED: 'محجوزة',
  CANCELLED: 'ملغاة',
};

type SummaryState = {
  tripId: string | null;
  requestId: number;
  summary: any;
  error: string;
};

export default function TripRatingScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const dispatch = useDispatch<any>();
  const { theme } = useTheme();
  const { colors } = theme;
  const isDriver = useSelector((state: any) => state.auth?.role) === 'DRIVER';
  const routeTrip = route.params?.trip;
  const tripId = route.params?.tripId || routeTrip?.id || null;
  const [retryCount, setRetryCount] = useState(0);
  const [loadResult, setLoadResult] = useState<SummaryState>({
    tripId: null,
    requestId: -1,
    summary: null,
    error: '',
  });
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [reason, setReason] = useState(REPORT_REASONS[0]);
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [ratingError, setRatingError] = useState('');
  const [reportError, setReportError] = useState('');
  const ratingSubmittedRef = useRef(false);
  const submitLockRef = useRef(false);

  useEffect(() => {
    if (!tripId) return undefined;
    let cancelled = false;
    client.get(`/shared/trips/${tripId}/summary`)
      .then(response => {
        if (cancelled) return;
        const summary = response.data?.data;
        if (!summary?.trip) throw new Error('بيانات الرحلة غير متاحة');
        setLoadResult({ tripId, requestId: retryCount, summary, error: '' });
      })
      .catch((requestError: any) => {
        if (cancelled) return;
        setLoadResult({
          tripId,
          requestId: retryCount,
          summary: null,
          error: requestError?.response?.data?.message || requestError?.message || 'تعذر تحميل ملخص الرحلة',
        });
      });
    return () => { cancelled = true; };
  }, [retryCount, tripId]);

  const resultIsCurrent = loadResult.tripId === tripId && loadResult.requestId === retryCount;
  const summary = resultIsCurrent ? loadResult.summary : null;
  const summaryError = resultIsCurrent ? loadResult.error : '';
  const loading = Boolean(tripId) && !resultIsCurrent;
  const trip = summary?.trip || routeTrip || {};
  const existingRating = summary?.myRating;
  const existingReport = summary?.myReport;
  const isSubmitted = (value: any) => Boolean(value) && (typeof value !== 'object' || value.submitted !== false);
  const hasRated = isSubmitted(existingRating);
  const hasReported = isSubmitted(existingReport);
  const otherParty = summary?.otherParty || (isDriver ? trip.client : trip.driver) || {};
  const reportedRating = typeof existingRating === 'object'
    ? existingRating.rateStars ?? existingRating.rating
    : null;
  const tripStatus = String(trip.status || '').toUpperCase();

  useEffect(() => {
    if (isDriver || !tripId) return undefined;
    return navigation.addListener('beforeRemove', (event: any) => {
      if (ratingSubmittedRef.current) return;
      event.preventDefault();
      if (hasRated) {
        Keyboard.dismiss();
        ratingSubmittedRef.current = true;
        dispatch(clearCurrentTrip());
        navigation.navigate('ClientTabs', { screen: 'Home' });
      }
    });
  }, [dispatch, hasRated, isDriver, navigation, tripId]);

  const finishClient = () => {
    Keyboard.dismiss();
    ratingSubmittedRef.current = true;
    dispatch(clearCurrentTrip());
    navigation.navigate('ClientTabs', { screen: 'Home' });
  };

  const finishDriver = () => {
    Keyboard.dismiss();
    dispatch(clearActiveTrip());
    navigation.reset({ index: 0, routes: [{ name: 'DriverTabs', params: { screen: 'Home' } }] });
  };

  const submitRating = async () => {
    if (submitLockRef.current || submitting || hasRated) return;
    if (!tripId || !summary) {
      setRatingError('ملخص الرحلة غير متاح. أعد المحاولة.');
      return;
    }
    if (!rating) {
      setRatingError('اختار تقييم من نجمة إلى 5 نجوم');
      return;
    }
    const ratedId = otherParty.id || (isDriver ? trip.clientId : trip.driverId);
    if (!ratedId) {
      setRatingError(isDriver ? 'بيانات العميل غير متاحة للتقييم' : 'بيانات السائق غير متاحة للتقييم');
      return;
    }

    Keyboard.dismiss();
    submitLockRef.current = true;
    setSubmitting(true);
    setRatingError('');
    try {
      await client.post(`/shared/trips/${tripId}/rate`, {
        ratedId,
        rateStars: rating,
        comment: comment.trim() || null,
      });
      if (isDriver) finishDriver();
      else finishClient();
    } catch (requestError: any) {
      setRatingError(requestError?.response?.data?.message || 'تعذر إرسال التقييم حاليًا');
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const submitReport = async () => {
    if (submitLockRef.current || submitting || hasReported) return;
    if (!tripId || !summary) {
      setReportError('ملخص الرحلة غير متاح. أعد المحاولة.');
      return;
    }
    const reportedId = otherParty.id || (isDriver ? trip.clientId : trip.driverId);
    if (!reportedId) {
      setReportError(isDriver ? 'بيانات العميل غير متاحة للإبلاغ' : 'بيانات السائق غير متاحة للإبلاغ');
      return;
    }

    Keyboard.dismiss();
    submitLockRef.current = true;
    setSubmitting(true);
    setReportError('');
    try {
      const reportReason = description.trim() ? `${reason}: ${description.trim()}` : reason;
      await client.post(`/shared/trips/${tripId}/report`, { reportedId, reason: reportReason });
      setLoadResult(current => current.tripId === tripId && current.summary
        ? { ...current, summary: { ...current.summary, myReport: { submitted: true, reason: reportReason } } }
        : current);
    } catch (requestError: any) {
      setReportError(requestError?.response?.data?.message || 'تعذر إرسال البلاغ حاليًا');
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const finishAfterExistingRating = () => {
    if (isDriver) finishDriver();
    else finishClient();
  };

  const retrySummary = () => {
    setLoadResult({ tripId: null, requestId: -1, summary: null, error: '' });
    setRetryCount(value => value + 1);
  };

  const startName = trip.startName || trip.startPin?.name || 'نقطة البداية';
  const endName = trip.endName || trip.endPin?.name || 'الوجهة';
  const tripItems = [
    { label: 'الحالة', value: STATUS_LABELS[tripStatus] || tripStatus || 'غير متاحة' },
    { label: 'الركاب', value: trip.ridersCount ?? trip.passengerCount },
    { label: 'السعر', value: trip.price != null ? `${trip.price} ج.م` : null },
    { label: 'المسافة', value: trip.route?.distanceKm != null ? `${trip.route.distanceKm} كم` : null },
    { label: 'الوقت', value: trip.route?.durationMin != null ? `${Math.round(trip.route.durationMin)} دقيقة` : null },
  ].filter(item => item.value != null);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingTop: 16, paddingBottom: 12 }}>
        <Pressable onPress={() => (isDriver ? finishDriver() : hasRated ? finishAfterExistingRating() : navigation.goBack())} accessibilityRole='button' accessibilityLabel='رجوع' style={{ width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceElevated }}>
          <BackIcon size={20} color={colors.textPrimary} />
        </Pressable>
        <Text style={{ ...theme.typography.title, color: colors.textPrimary }}>تقييم الرحلة</Text>
      </View>

      {loading ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
          <ActivityIndicator color={colors.primary} />
          <Text style={{ color: colors.textSecondary, marginTop: 12 }}>جاري تحميل ملخص الرحلة</Text>
        </View>
      ) : summaryError || !tripId ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24 }}>
          <Ionicons name='alert-circle-outline' size={34} color={colors.error} />
          <Text style={{ color: colors.error, textAlign: 'center' }}>{summaryError || 'معرّف الرحلة غير متاح'}</Text>
          {tripId ? (
            <Pressable onPress={retrySummary} style={{ paddingHorizontal: 18, paddingVertical: 12, borderRadius: 12, backgroundColor: colors.primary }}>
              <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>إعادة المحاولة</Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <>
          <KeyboardScreen style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, gap: 14, padding: 16, paddingBottom: 24 }} keyboardShouldPersistTaps='handled'>
            <View style={{ padding: 16, gap: 14, borderRadius: 22, backgroundColor: colors.surface, borderColor: colors.border, borderWidth: theme.borderWidths.subtle, ...theme.shadows.card }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ width: 58, height: 58, borderRadius: 29, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primaryMuted }}>
                  {otherParty.avatar ? (
                    <Image source={{ uri: otherParty.avatar }} style={{ width: 58, height: 58 }} />
                  ) : (
                    <Ionicons name='person' size={28} color={colors.primary} />
                  )}
                </View>
                <View style={{ flex: 1, alignItems: 'flex-end', gap: 3 }}>
                  <Text style={{ ...theme.typography.caption, color: colors.textSecondary }}>{isDriver ? 'العميل' : 'السائق'}</Text>
                  <Text numberOfLines={1} style={{ ...theme.typography.title, color: colors.textPrimary }}>{otherParty.name || (isDriver ? 'العميل' : 'السائق')}</Text>
                  {otherParty.avgRating != null ? <Text style={{ color: colors.warning, fontWeight: '700' }}>★ {Number(otherParty.avgRating).toFixed(1)}</Text> : null}
                </View>
              </View>

              <View style={{ gap: 8, paddingTop: 12, borderTopColor: colors.divider, borderTopWidth: theme.borderWidths.subtle }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Ionicons name='radio-button-on' size={17} color={colors.primary} />
                  <Text numberOfLines={1} style={{ flex: 1, color: colors.textPrimary, textAlign: 'right', fontWeight: '700' }}>{startName}</Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Ionicons name='location' size={17} color={colors.error} />
                  <Text numberOfLines={1} style={{ flex: 1, color: colors.textPrimary, textAlign: 'right', fontWeight: '700' }}>{endName}</Text>
                </View>
              </View>

              {tripItems.length ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {tripItems.map(item => (
                    <View key={item.label} style={{ paddingHorizontal: 10, paddingVertical: 7, borderRadius: 12, backgroundColor: colors.surfaceElevated }}>
                      <Text style={{ color: colors.textSecondary, fontSize: 11 }}>{item.label}: {item.value}</Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>

            <View style={{ padding: 16, gap: 14, borderRadius: 22, backgroundColor: colors.surface, borderColor: colors.border, borderWidth: theme.borderWidths.subtle, ...theme.shadows.card }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons name='star' size={20} color={colors.rating} />
                <Text style={{ ...theme.typography.title, color: colors.textPrimary }}>تقييم الرحلة</Text>
              </View>
              {hasRated ? (
                <View style={{ alignItems: 'center', gap: 6, paddingVertical: 8 }}>
                  <Text style={{ color: colors.success, fontWeight: '800' }}>تم إرسال تقييمك</Text>
                  {reportedRating ? <Text style={{ color: colors.rating, fontSize: 20 }}>{'★'.repeat(Math.max(0, Math.min(5, Number(reportedRating))))}</Text> : null}
                </View>
              ) : (
                <>
                  <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 10 }}>
                    {[1, 2, 3, 4, 5].map(star => (
                      <Pressable key={star} onPress={() => { setRating(star); setRatingError(''); }} accessibilityRole='button' accessibilityLabel={`${star} نجوم`} hitSlop={6}>
                        <Ionicons name={star <= rating ? 'star' : 'star-outline'} size={36} color={colors.rating} />
                      </Pressable>
                    ))}
                  </View>
                  <AppTextField kind='multiline' value={comment} onChangeText={setComment} placeholder='تعليق اختياري' maxLength={300} />
                  {ratingError ? <Text style={{ color: colors.error, textAlign: 'right' }}>{ratingError}</Text> : null}
                </>
              )}
            </View>

            <View style={{ padding: 16, gap: 14, borderRadius: 22, backgroundColor: colors.surface, borderColor: colors.border, borderWidth: theme.borderWidths.subtle, ...theme.shadows.card }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons name='flag-outline' size={19} color={colors.error} />
                <Text style={{ ...theme.typography.title, color: colors.textPrimary }}>الإبلاغ عن مشكلة</Text>
              </View>
              {hasReported ? (
                <Text style={{ color: colors.success, textAlign: 'right', fontWeight: '700' }}>تم إرسال بلاغك {existingReport?.status ? `· ${existingReport.status}` : ''}</Text>
              ) : (
                <>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {REPORT_REASONS.map(item => (
                      <Pressable key={item} onPress={() => setReason(item)} style={{
                        paddingHorizontal: 12, paddingVertical: 9, borderRadius: 14,
                        backgroundColor: reason === item ? colors.errorMuted : colors.surfaceElevated,
                        borderColor: reason === item ? colors.error : colors.border,
                        borderWidth: 1,
                      }}>
                        <Text style={{ color: reason === item ? colors.error : colors.textSecondary, fontWeight: '700' }}>{item}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <AppTextField kind='multiline' value={description} onChangeText={setDescription} placeholder='وصف اختياري للمشكلة' maxLength={500} />
                  {reportError ? <Text style={{ color: colors.error, textAlign: 'right' }}>{reportError}</Text> : null}
                  <Pressable disabled={submitting} onPress={submitReport} style={{ minHeight: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: colors.error, opacity: submitting ? 0.6 : 1 }}>
                    {submitting ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>إرسال البلاغ</Text>}
                  </Pressable>
                </>
              )}
            </View>
          </KeyboardScreen>

          <KeyboardStickyCard
            style={{ paddingHorizontal: 16, paddingBottom: 12 }}
            cardStyle={{ padding: 0, backgroundColor: colors.background, borderWidth: 0, elevation: 0, shadowOpacity: 0 }}>
            {hasRated ? (
              <Pressable disabled={submitting} onPress={finishAfterExistingRating} style={{ minHeight: 50, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: colors.primary }}>
                <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>العودة للرئيسية</Text>
              </Pressable>
            ) : (
              <Pressable disabled={submitting || !rating} onPress={submitRating} style={{ minHeight: 50, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: colors.primary, opacity: submitting || !rating ? 0.6 : 1 }}>
                {submitting ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>إرسال التقييم</Text>}
              </Pressable>
            )}
            {isDriver && !hasRated ? (
              <Pressable disabled={submitting} onPress={finishDriver} style={{ paddingVertical: 9 }}>
                <Text style={{ color: colors.textMuted, textAlign: 'center' }}>تخطي التقييم والعودة للرئيسية</Text>
              </Pressable>
            ) : null}
          </KeyboardStickyCard>
        </>
      )}
    </View>
  );
}
