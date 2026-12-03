import React, { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useDispatch, useSelector } from 'react-redux';
import { register } from '../../redux/slices/driver/authSlice';
import { useTheme } from '../../theme/useTheme';
import AppTextField from '../../shared/components/AppTextField';

const fields = [
  ['name', 'الاسم بالكامل'], ['username', 'اسم المستخدم'], ['phone', 'رقم الهاتف'],
  ['email', 'البريد الإلكتروني (اختياري)'], ['referralCode', 'كود الدعوة (اختياري)'],
] as const;

export default function DriverSignUp({ navigation }: any) {
  const dispatch = useDispatch<any>();
  const { theme } = useTheme();
  const loading = useSelector((state: any) => state.auth.loading);
  const serverError = useSelector((state: any) => state.auth.error);
  const [values, setValues] = useState<Record<string, string>>({});
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const submit = async () => {
    const required = ['name', 'username', 'phone'];
    if (required.some(key => !values[key]?.trim()) || !password) return setError('من فضلك أكمل كل الحقول المطلوبة.');
    if (password.length < 8) return setError('كلمة السر لازم تكون 8 أحرف على الأقل');
    if (password !== confirmation) return setError('كلمتا المرور غير متطابقتين.');
    const digits = values.phone.replace(/\s+/g, '').replace(/^0/, '');
    if (!/^(10|11|12|15)\d{8}$/.test(digits)) return setError('أدخل رقم هاتف مصري صحيح.');
    setError('');
    try { await (dispatch as any)((register as any)({ ...values, phone: `+20${digits}`, password })).unwrap(); }
    catch (requestError: any) { setError(requestError?.message || 'تعذر إنشاء الحساب.'); }
  };
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}>
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ flexGrow: 1, padding: 24, paddingBottom: 40, gap: 12 }}
          keyboardShouldPersistTaps='handled'
          showsVerticalScrollIndicator={false}
        >
          <Text style={{ ...theme.typography.display, color: theme.colors.textPrimary, textAlign: 'center' }}>إنشاء حساب سائق</Text>
          <Text style={{ ...theme.typography.body, color: theme.colors.textSecondary, textAlign: 'center', marginBottom: 8 }}>أكمل بيانات حسابك الآن، وبيانات السيارة والمستندات من شاشة الملف لاحقًا.</Text>
          {(error || serverError) ? <Text style={{ ...theme.typography.caption, color: theme.colors.error, textAlign: 'center' }}>{error || serverError}</Text> : null}
          {fields.map(([key, label]) => (
            <AppTextField
              key={key}
              kind={key === 'phone' ? 'phone' : key === 'email' ? 'email' : key === 'username' ? 'username' : key === 'referralCode' ? 'code' : 'name'}
              value={values[key] || ''}
              onChangeText={(value: string) => setValues(current => ({ ...current, [key]: value }))}
              placeholder={label}
            />
          ))}
          <AppTextField kind='newPassword' value={password} onChangeText={setPassword} placeholder='كلمة المرور' />
          <AppTextField kind='newPassword' value={confirmation} onChangeText={setConfirmation} placeholder='تأكيد كلمة المرور' />
          <Pressable onPress={submit} disabled={loading} style={{ alignItems: 'center', padding: 15, borderRadius: 12, backgroundColor: theme.colors.primary, opacity: loading ? .6 : 1 }}>
            {loading ? <ActivityIndicator color={theme.colors.onPrimary} /> : <Text style={{ ...theme.typography.subtitle, color: theme.colors.onPrimary, fontWeight: '800' }}>إنشاء الحساب</Text>}
          </Pressable>
          <Pressable onPress={() => navigation.navigate('Login')}>
            <Text style={{ ...theme.typography.body, color: theme.colors.textSecondary, textAlign: 'center' }}>لديك حساب بالفعل؟ سجل الدخول</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
