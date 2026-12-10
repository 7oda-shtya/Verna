import React, { useCallback } from 'react';
import { ActivityIndicator, FlatList, Image, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useDispatch, useSelector } from 'react-redux';
import { fetchChats } from '../../redux/slices/chatSlice';
import { useTheme } from '../../theme/useTheme';
import { useTabBarSpace } from '../../navigation/useTabBarSpace';

const formatMessageTime = value => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  return date.toDateString() === now.toDateString()
    ? date.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' });
};

const getTripStatusLabel = status => ({
  BOOKED: 'رحلة مؤكدة',
  STARTED: 'الرحلة جارية',
  COMPLETED: 'رحلة مكتملة',
  CANCELLED: 'رحلة ملغاة',
  CANCELLED_BY_CLIENT: 'رحلة ملغاة',
  CANCELLED_BY_DRIVER: 'رحلة ملغاة',
}[String(status || '').toUpperCase()] || 'محادثة الرحلة');

export default function ChatsScreen({ navigation }) {
  const dispatch = useDispatch();
  const { theme } = useTheme();
  const { colors } = theme;
  const tabBarSpace = useTabBarSpace();
  const { chats, loadingChats, error } = useSelector(state => state.chat);

  useFocusEffect(useCallback(() => {
    dispatch(fetchChats());
  }, [dispatch]));

  const openChat = chat => navigation.navigate('TripChat', {
    tripId: chat.tripId,
    tripStatus: chat.tripStatus,
  });

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <SafeAreaView edges={['top']}>
        <View style={{ paddingHorizontal: 20, paddingBottom: 14 }}>
          <Text style={{ ...theme.typography.title, color: colors.textPrimary, textAlign: 'right' }}>المحادثات</Text>
        </View>
      </SafeAreaView>
      {loadingChats && chats.length === 0 ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator size='large' color={colors.primary} />
        </View>
      ) : error && chats.length === 0 ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <Ionicons name='alert-circle-outline' size={42} color={colors.error} />
          <Text style={{ ...theme.typography.body, color: colors.textSecondary, textAlign: 'center', marginTop: 10 }}>{error}</Text>
          <Pressable onPress={() => dispatch(fetchChats())} style={{ ...theme.components.secondaryButton, paddingHorizontal: 18, paddingVertical: 10, marginTop: 14 }}>
            <Text style={{ ...theme.components.secondaryButtonText }}>حاول مرة أخرى</Text>
          </Pressable>
        </View>
      ) : chats.length === 0 ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <Ionicons name='chatbubbles-outline' size={46} color={colors.textMuted} />
          <Text style={{ ...theme.typography.subtitle, color: colors.textSecondary, marginTop: 12 }}>مفيش محادثات لسه</Text>
        </View>
      ) : (
        <FlatList
          data={chats}
          keyExtractor={item => item.tripId}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: Math.max(120, tabBarSpace), gap: 10 }}
          refreshing={loadingChats}
          onRefresh={() => dispatch(fetchChats())}
          renderItem={({ item }) => {
            const otherParty = item.otherParty || item.participant || {};
            const latestMessage = item.lastMessage;
            return (
              <Pressable
                onPress={() => openChat(item)}
                accessibilityRole='button'
                accessibilityLabel={`محادثة ${otherParty.name || 'الرحلة'}`}
                style={{ ...theme.components.card, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                {otherParty.avatar ? (
                  <Image source={{ uri: otherParty.avatar }} style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: colors.surfaceElevated }} />
                ) : (
                  <View style={{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primaryMuted }}>
                    <Ionicons name='person-outline' size={23} color={colors.primary} />
                  </View>
                )}
                <View style={{ flex: 1, alignItems: 'flex-end', gap: 5 }}>
                  <View style={{ width: '100%', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text numberOfLines={1} style={{ ...theme.typography.subtitle, color: colors.textPrimary, flex: 1, textAlign: 'right' }}>
                      {otherParty.name || 'مستخدم الرحلة'}
                    </Text>
                    <Text style={{ ...theme.typography.tiny, color: colors.textMuted, marginStart: 8 }}>
                      {formatMessageTime(latestMessage?.createdAt)}
                    </Text>
                  </View>
                  <View style={{ width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <Text numberOfLines={1} style={{ ...theme.typography.caption, color: colors.textSecondary, flex: 1, textAlign: 'right' }}>
                      {latestMessage?.content || getTripStatusLabel(item.tripStatus)}
                    </Text>
                    {item.unreadCount > 0 ? (
                      <View style={{ minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary }}>
                        <Text style={{ ...theme.typography.tiny, color: colors.onPrimary }}>{item.unreadCount > 99 ? '99+' : item.unreadCount}</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={{ ...theme.typography.tiny, color: colors.textMuted, alignSelf: 'flex-end' }}>{getTripStatusLabel(item.tripStatus)}</Text>
                </View>
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}
