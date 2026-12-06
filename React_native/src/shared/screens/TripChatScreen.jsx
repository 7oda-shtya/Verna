import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  Image,
  Linking,
  Pressable,
  Text,
  View,
} from 'react-native';
import { KeyboardAvoidingView, useKeyboardState } from 'react-native-keyboard-controller';
import { useDispatch, useSelector } from 'react-redux';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { clearChatError, fetchTripMessages, fetchUnreadChatCount, markTripMessagesRead, receiveChatMessage } from '../../redux/slices/chatSlice';
import { emit, on } from '../../client/services/socket.service';
import { useTheme } from '../../theme/useTheme';
import AppTextField from '../components/AppTextField';

const formatMessageTime = value => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
};

const getClosedNote = status => {
  const normalized = String(status || '').toUpperCase();
  if (normalized === 'COMPLETED') return 'انتهت الرحلة، ولم يعد إرسال الرسائل متاحًا.';
  if (normalized.includes('CANCELLED')) return 'أُغلقت الرحلة، ولم يعد إرسال الرسائل متاحًا.';
  if (normalized === 'PENDING') return 'المحادثة متاحة بعد تأكيد الرحلة.';
  return 'المحادثة مغلقة ولا يمكن إرسال رسائل جديدة.';
};

const getTripStatusLabel = status => ({
  BOOKED: 'رحلة مؤكدة',
  STARTED: 'الرحلة جارية',
  COMPLETED: 'رحلة مكتملة',
  CANCELLED: 'رحلة ملغاة',
  CANCELLED_BY_CLIENT: 'رحلة ملغاة',
  CANCELLED_BY_DRIVER: 'رحلة ملغاة',
}[String(status || '').toUpperCase()] || 'محادثة الرحلة');

export default function TripChatScreen({ route, navigation }) {
  const tripId = route.params?.tripId;
  const dispatch = useDispatch();
  const listRef = useRef(null);
  const insets = useSafeAreaInsets();
  const keyboardVisible = useKeyboardState(state => state.isVisible);
  const { theme } = useTheme();
  const { colors } = theme;
  const user = useSelector(state => state.auth);
  const userId = user?.id || user?.user?.id;
  const { messagesByTripId, tripStatuses, otherParties, canSendByTrip, loadingMessages, error: loadError } = useSelector(state => state.chat);
  const messages = useMemo(() => messagesByTripId[tripId] || [], [messagesByTripId, tripId]);
  const otherParty = otherParties[tripId] || route.params?.otherParty || {};
  const tripStatus = tripStatuses[tripId] || route.params?.tripStatus;
  const canSend = canSendByTrip[tripId] === true;
  const [content, setContent] = useState('');
  const [sendError, setSendError] = useState('');
  const [sending, setSending] = useState(false);

  const markRead = useCallback(async () => {
    try {
      await dispatch(markTripMessagesRead(tripId)).unwrap();
      dispatch(fetchUnreadChatCount());
    } catch {
      // The unread count refreshes when this conversation is opened again.
    }
  }, [dispatch, tripId]);

  const phone = otherParty.phone || otherParty.phoneNumber;
  const otherPartyName = otherParty.name || otherParty.username || 'محادثة الرحلة';

  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: false });
    return () => navigation.setOptions({ headerShown: true });
  }, [navigation]);

  useFocusEffect(useCallback(() => {
    if (!tripId) return undefined;
    let cancelled = false;
    let unsubscribe;
    dispatch(clearChatError());
    markRead();
    on('chat:message', message => {
      if (message?.tripId !== tripId) return;
      dispatch(receiveChatMessage({ message, userId }));
      if (message.senderId !== userId) markRead();
    }).then(cleanup => {
      if (cancelled) {
        cleanup();
        return;
      }
      unsubscribe = cleanup;
      return emit('trip:join', tripId);
    }).catch(error => setSendError(error.message));
    dispatch(fetchTripMessages(tripId)).unwrap().catch(() => {});
    return () => {
      cancelled = true;
      unsubscribe?.();
      emit('trip:leave', tripId).catch(() => {});
    };
  }, [dispatch, markRead, tripId, userId]));

  useEffect(() => {
    if (messages.length) listRef.current?.scrollToEnd?.({ animated: true });
  }, [messages.length]);

  useEffect(() => {
    const subscription = Keyboard.addListener('keyboardDidShow', () => {
      listRef.current?.scrollToEnd?.({ animated: true });
    });
    return () => subscription.remove();
  }, []);

  const callOtherParty = useCallback(async () => {
    if (!phone) {
      setSendError('رقم الهاتف غير متاح');
      return;
    }
    try {
      await Linking.openURL(`tel:${phone}`);
    } catch {
      setSendError('تعذر فتح تطبيق الاتصال');
    }
  }, [phone]);

  const send = useCallback(async () => {
    const text = content.trim();
    if (!text || !canSend || sending) return;
    setSending(true);
    setSendError('');
    try {
      const response = await new Promise((resolve, reject) => {
        emit('chat:message', { tripId, content: text }, result => {
          if (result?.success) resolve(result);
          else reject(new Error(result?.message || 'تعذر إرسال الرسالة'));
        }).catch(reject);
      });
      if (response?.data) dispatch(receiveChatMessage({ message: response.data, userId }));
      setContent('');
    } catch (error) {
      setSendError(error.message || 'تعذر إرسال الرسالة');
    } finally {
      setSending(false);
    }
  }, [canSend, content, dispatch, sending, tripId, userId]);

  return (
    <KeyboardAvoidingView behavior='padding' style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10, borderBottomColor: colors.divider, borderBottomWidth: theme.borderWidths.subtle }}>
        <Pressable onPress={() => navigation.goBack()} accessibilityRole='button' accessibilityLabel='رجوع' style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 20, backgroundColor: colors.surfaceElevated }}>
          <Ionicons name='arrow-forward' size={20} color={colors.textPrimary} />
        </Pressable>
        {otherParty.avatar ? (
          <Image source={{ uri: otherParty.avatar }} style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: colors.surfaceElevated }} />
        ) : (
          <View style={{ width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 21, backgroundColor: colors.primaryMuted }}>
            <Ionicons name='person-outline' size={20} color={colors.primary} />
          </View>
        )}
        <View style={{ flex: 1, alignItems: 'flex-end' }}>
          <Text numberOfLines={1} style={{ ...theme.typography.subtitle, color: colors.textPrimary }}>{otherPartyName}</Text>
          <Text style={{ ...theme.typography.tiny, color: colors.textSecondary }}>{getTripStatusLabel(tripStatus)}</Text>
        </View>
        {canSend ? (
          <Pressable onPress={callOtherParty} accessibilityRole='button' accessibilityLabel={`اتصال بـ ${otherPartyName}`} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 20, backgroundColor: colors.primaryMuted }}>
            <Ionicons name='call-outline' size={20} color={colors.primary} />
          </Pressable>
        ) : null}
      </View>
      {loadError || sendError ? (
        <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8, marginHorizontal: 12, marginTop: 10, padding: 10, borderRadius: theme.radius.md, backgroundColor: colors.errorMuted }}>
          <Ionicons name='alert-circle-outline' size={18} color={colors.error} />
          <Text style={{ ...theme.typography.caption, color: colors.error, flex: 1, textAlign: 'right' }}>{sendError || loadError}</Text>
          <Pressable onPress={() => { setSendError(''); dispatch(clearChatError()); }} hitSlop={8}>
            <Ionicons name='close' size={18} color={colors.error} />
          </Pressable>
        </View>
      ) : null}
      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={item => item.id}
        renderItem={({ item }) => {
          const isMine = item.senderId === userId;
          return (
            <View style={{ alignSelf: isMine ? 'flex-end' : 'flex-start', maxWidth: '84%', paddingHorizontal: 12, paddingVertical: 9, borderRadius: 16, backgroundColor: isMine ? colors.primary : colors.surface, borderColor: isMine ? colors.primary : colors.border, borderWidth: theme.borderWidths.subtle }}>
              <Text style={{ ...theme.typography.body, color: isMine ? colors.onPrimary : colors.textPrimary, textAlign: 'right' }}>{item.content}</Text>
              <Text style={{ ...theme.typography.tiny, color: isMine ? colors.onPrimary : colors.textMuted, opacity: 0.8, textAlign: 'left', marginTop: 4 }}>
                {formatMessageTime(item.createdAt)}
              </Text>
            </View>
          );
        }}
        style={{ flex: 1 }}
        contentContainerStyle={{ flexGrow: 1, padding: 14, gap: 10, justifyContent: messages.length ? 'flex-start' : 'center' }}
        keyboardDismissMode='interactive'
        keyboardShouldPersistTaps='handled'
        onContentSizeChange={() => listRef.current?.scrollToEnd?.({ animated: true })}
        ListEmptyComponent={loadingMessages ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator size='large' color={colors.primary} />
          </View>
        ) : (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 28 }}>
            <Ionicons name='chatbubble-ellipses-outline' size={36} color={colors.textMuted} />
            <Text style={{ ...theme.typography.body, color: colors.textSecondary }}>ابدأ المحادثة برسالة</Text>
          </View>
        )}
      />

      <View style={{ paddingHorizontal: 14, paddingTop: 10, paddingBottom: keyboardVisible ? 8 : insets.bottom + 8, backgroundColor: colors.background, borderTopColor: colors.divider, borderTopWidth: theme.borderWidths.subtle }}>
        {canSend ? (
          <View style={{ flexDirection: 'row-reverse', alignItems: 'flex-end', gap: 8, padding: 10, borderRadius: theme.radius.lg, backgroundColor: colors.surface, borderColor: colors.border, borderWidth: theme.borderWidths.subtle }}>
            <AppTextField
              kind='text'
              value={content}
              onChangeText={setContent}
              placeholder='اكتب رسالة'
              containerStyle={{ flex: 1 }}
              maxLength={2000}
              returnKeyType='send'
              blurOnSubmit={false}
              onSubmitEditing={send}
              disabled={sending}
            />
            <Pressable
              accessibilityRole='button'
              accessibilityLabel='إرسال الرسالة'
              disabled={!content.trim() || sending}
              onPress={send}
              style={{ width: 52, height: 52, alignItems: 'center', justifyContent: 'center', borderRadius: 16, backgroundColor: colors.primary, opacity: !content.trim() || sending ? 0.5 : 1 }}>
              {sending ? <ActivityIndicator size='small' color={colors.onPrimary} /> : <Ionicons name='send' size={20} color={colors.onPrimary} />}
            </Pressable>
          </View>
        ) : (
          <View style={{ paddingHorizontal: 6, paddingVertical: 8 }}>
            <Text style={{ ...theme.typography.caption, color: colors.textSecondary, textAlign: 'center' }}>
              {tripStatus ? getClosedNote(tripStatus) : 'جارٍ التحقق من حالة الرحلة…'}
            </Text>
          </View>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}
