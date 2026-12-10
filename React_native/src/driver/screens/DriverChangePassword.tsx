import React, { useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import BackIcon from '../../shared/components/BackIcon';
import { changePasswordRequest } from '../../api/auth.api';
import { useTheme } from '../../theme/useTheme';
import AppTextField from '../../shared/components/AppTextField';
import KeyboardScreen from '../../shared/components/KeyboardScreen';

// Mirrors src/client/screens/ChangePassword.jsx, but navigates back to DriverTabs (not
// ClientTabs) on success and drops the "forgot current password" link — driver's login
// screen already has its own path into AccountPasswordReset.
const PasswordField = ({ value, onChangeText, placeholder, kind }: any) => (
  <AppTextField kind={kind} value={value} onChangeText={onChangeText} placeholder={placeholder} />
);

export default function DriverChangePassword({ navigation }: any) {
  const { theme } = useTheme();
  const { colors } = theme;
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const submit = async () => {
    if (!currentPassword) return setError('اكتب كلمة السر الحالية');
    if (newPassword.length < 8) return setError('كلمة السر الجديدة لازم تكون 8 أحرف على الأقل');
    if (newPassword !== confirmPassword) return setError('كلمتا السر الجديدتان غير متطابقتين');
    setLoading(true);
    setError('');
    setMessage('');
    try {
      await changePasswordRequest(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setMessage('تم تغيير كلمة السر بنجاح');
      Keyboard.dismiss();
      navigation.navigate('DriverTabs', { screen: 'Home' });
    } catch (requestError: any) {
      setError(requestError.response?.data?.message || 'تعذر تغيير كلمة السر');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.background }}>
      <KeyboardScreen contentContainerStyle={{ padding: 20 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 28 }}>
          <Pressable onPress={() => { Keyboard.dismiss(); navigation.goBack(); }}><BackIcon size={25} color={colors.textPrimary} /></Pressable>
          <Text style={{ color: colors.textPrimary, fontSize: 23, fontWeight: '800' }}>تغيير كلمة السر</Text>
        </View>
        <View style={{ ...theme.components.card, padding: 20, gap: 14 }}>
          <Text style={{ color: colors.textSecondary, lineHeight: 22 }}>لأمان حسابك، اكتب كلمة السر الحالية ثم اختر كلمة سر جديدة.</Text>
          <PasswordField kind='currentPassword' value={currentPassword} onChangeText={setCurrentPassword} placeholder='كلمة السر الحالية' />
          <PasswordField kind='newPassword' value={newPassword} onChangeText={setNewPassword} placeholder='كلمة السر الجديدة' />
          <PasswordField kind='newPassword' value={confirmPassword} onChangeText={setConfirmPassword} placeholder='تأكيد كلمة السر الجديدة' />
          {error ? <Text style={{ color: colors.error, textAlign: 'center' }}>{error}</Text> : null}
          {message ? <Text style={{ color: colors.success, textAlign: 'center' }}>{message}</Text> : null}
          <Pressable disabled={loading} onPress={submit} style={{ ...theme.components.primaryButton, padding: 15, opacity: loading ? 0.65 : 1 }}>
            {loading ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={{ ...theme.components.primaryButtonText, textAlign: 'center' }}>حفظ كلمة السر الجديدة</Text>}
          </Pressable>
        </View>
      </KeyboardScreen>
    </SafeAreaView>
  );
}