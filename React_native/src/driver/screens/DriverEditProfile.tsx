import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useDispatch, useSelector } from 'react-redux';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Ionicons } from '@expo/vector-icons';
import { updateProfile } from '../../redux/slices/driver/authSlice';
import { useTheme } from '../../theme/useTheme';

// Mirrors src/client/screens/EditProfile.jsx, scoped down to what the driver's profile
// endpoint accepts (name, email, avatar) — no username/phone/address fields, since drivers
// don't have those on their screens and the backend endpoint doesn't take them either.
export default function DriverEditProfile({ navigation }: any) {
  const dispatch = useDispatch<any>();
  const user = useSelector((state: any) => state.auth);
  const { theme } = useTheme();
  const { colors } = theme;

  const initialForm = useMemo(
    () => ({
      name: user?.name || '',
      email: user?.email || '',
    }),
    [user]
  );

  const [form, setForm] = useState(initialForm);
  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState({ email: '' });
  const [generalError, setGeneralError] = useState('');
  const [loading, setLoading] = useState(false);
  const [exitModalVisible, setExitModalVisible] = useState(false);
  const [focusedField, setFocusedField] = useState<string | null>(null);

  const getInputStyle = (field: string) => [
    focusedField === field ? theme.components.inputFocused : theme.components.input,
    (fieldErrors as any)[field] ? { borderColor: colors.error } : null,
  ];

  const hasChanges = useMemo(
    () => avatarUri !== null || Object.keys(initialForm).some(key => (form as any)[key] !== (initialForm as any)[key]),
    [form, initialForm, avatarUri]
  );

  const hasChangesRef = useRef(hasChanges);
  useEffect(() => { hasChangesRef.current = hasChanges; }, [hasChanges]);

  const pendingAction = useRef<any>(null);

  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove', (e: any) => {
      if (!hasChangesRef.current) return;
      e.preventDefault();
      pendingAction.current = e.data.action;
      setExitModalVisible(true);
    });
    return unsubscribe;
  }, [navigation]);

  const updateField = (key: string, value: string) => {
    setForm(prev => ({ ...prev, [key]: value }));
    if ((fieldErrors as any)[key]) setFieldErrors(prev => ({ ...prev, [key]: '' }));
    if (generalError) setGeneralError('');
  };

  const pickAvatar = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('محتاجين إذن', 'محتاجين إذن الوصول للصور عشان تقدر تغيّر صورة البروفايل');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 1,
    });

    if (result.canceled) return;

    try {
      const context = ImageManipulator.manipulate(result.assets[0].uri);
      context.resize({ width: 512, height: 512 });
      const rendered = await context.renderAsync();
      const saved = await rendered.saveAsync({ compress: 0.7, format: SaveFormat.JPEG });
      setAvatarUri(saved.uri);
    } catch {
      setAvatarUri(result.assets[0].uri);
    }
  };

  const validate = () => {
    if (!form.name.trim()) {
      setGeneralError('الاسم مطلوب');
      return false;
    }
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      setFieldErrors(prev => ({ ...prev, email: 'أدخل بريد إلكتروني صحيح' }));
      return false;
    }
    return true;
  };

  const persist = async () => {
    setGeneralError('');
    if (!validate()) return false;

    const formData = new FormData();
    formData.append('name', form.name.trim());
    formData.append('email', form.email.trim());
    if (avatarUri) {
      formData.append('avatar', {
        uri: avatarUri,
        name: 'avatar.jpg',
        type: 'image/jpeg',
      } as any);
    }

    setLoading(true);
    try {
      await dispatch(updateProfile(formData)).unwrap();
      return true;
    } catch (err: any) {
      if (err?.field && err.field in fieldErrors) {
        setFieldErrors(prev => ({ ...prev, [err.field]: err.message }));
      } else {
        setGeneralError(err?.message || 'حصل خطأ، حاول تاني');
      }
      return false;
    } finally {
      setLoading(false);
    }
  };

  const leave = () => {
    if (pendingAction.current) {
      navigation.dispatch(pendingAction.current);
    } else {
      navigation.goBack();
    }
  };

  const handleSave = async () => {
    const ok = await persist();
    if (ok) leave();
  };

  const handleBackPress = () => {
    if (hasChanges) {
      setExitModalVisible(true);
    } else {
      navigation.goBack();
    }
  };

  const handleDiscard = () => {
    setExitModalVisible(false);
    leave();
  };

  const handleSaveAndExit = async () => {
    const ok = await persist();
    setExitModalVisible(false);
    if (ok) leave();
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 12, paddingBottom: 40 }} keyboardShouldPersistTaps='handled'>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 24 }}>
          <Pressable onPress={handleBackPress}><Ionicons name='arrow-back' size={25} color={colors.textPrimary} /></Pressable>
          <Text style={{ color: colors.textPrimary, fontSize: 23, fontWeight: '800' }}>تعديل البيانات الشخصية</Text>
        </View>

        {generalError ? (
          <View style={{ marginBottom: 16, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: colors.errorMuted, borderColor: colors.error, borderWidth: theme.borderWidths.subtle }}>
            <Text style={{ textAlign: 'center', fontSize: 13, color: colors.error }}>{generalError}</Text>
          </View>
        ) : null}

        <View style={{ alignItems: 'center', gap: 10, marginBottom: 24 }}>
          <Pressable onPress={pickAvatar} style={{ position: 'relative' }}>
            <Image
              style={{ width: 112, height: 112, borderRadius: 56, ...theme.components.avatar }}
              source={avatarUri ? { uri: avatarUri } : user?.avatar ? { uri: user.avatar } : require('../../../assets/images/user-icon.png')}
            />
            <View style={{ position: 'absolute', bottom: 0, right: 0, width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary, borderColor: colors.background, borderWidth: 3 }}>
              <Ionicons name='camera' size={16} color={colors.onPrimary} />
            </View>
          </Pressable>
        </View>

        <View style={{ gap: 14 }}>
          <View>
            <Text style={{ color: colors.textSecondary, marginBottom: 6, textAlign: 'right' }}>الاسم</Text>
            <TextInput
              value={form.name}
              onChangeText={v => updateField('name', v)}
              onFocus={() => setFocusedField('name')}
              onBlur={() => setFocusedField(null)}
              style={[...getInputStyle('name'), { color: colors.textPrimary, height: 52, textAlign: 'right' } as any]}
              placeholder='اكتب اسمك'
              placeholderTextColor={colors.placeholder}
            />
          </View>

          <View>
            <Text style={{ color: colors.textSecondary, marginBottom: 6, textAlign: 'right' }}>البريد الإلكتروني (اختياري)</Text>
            <TextInput
              value={form.email}
              onChangeText={v => updateField('email', v)}
              onFocus={() => setFocusedField('email')}
              onBlur={() => setFocusedField(null)}
              keyboardType='email-address'
              autoCapitalize='none'
              style={[...getInputStyle('email'), { color: colors.textPrimary, height: 52, textAlign: 'right' } as any]}
              placeholder='example@mail.com'
              placeholderTextColor={colors.placeholder}
            />
            {fieldErrors.email ? <Text style={{ color: colors.error, marginTop: 4, fontSize: 12, textAlign: 'right' }}>{fieldErrors.email}</Text> : null}
          </View>

          <View style={{ padding: 14, borderRadius: 14, backgroundColor: colors.surfaceElevated, borderColor: colors.border, borderWidth: theme.borderWidths.subtle }}>
            <Text style={{ color: colors.textSecondary, textAlign: 'right', lineHeight: 20, fontSize: 13 }}>
              مش هينفع تعدّل رقم الهاتف من هنا لأنه مربوط بحسابك وتأكيد الهوية. لو محتاج تغيّره، تواصل مع الدعم.
            </Text>
          </View>
        </View>

        <Pressable disabled={loading} onPress={handleSave} style={{ ...theme.components.primaryButton, padding: 15, marginTop: 24, opacity: loading ? 0.65 : 1 }}>
          {loading ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={{ ...theme.components.primaryButtonText, textAlign: 'center' }}>حفظ التعديلات</Text>}
        </Pressable>
      </ScrollView>

      <Modal visible={exitModalVisible} transparent animationType='fade' onRequestClose={() => setExitModalVisible(false)}>
        <View style={{ flex: 1, justifyContent: 'center', padding: 24, backgroundColor: colors.backdrop }}>
          <View style={{ ...theme.components.modal, padding: 20, gap: 14 }}>
            <Text style={{ color: colors.textPrimary, fontSize: 20, fontWeight: '800', textAlign: 'center' }}>عندك تعديلات لسه متحفظتش</Text>
            <Text style={{ color: colors.textSecondary, textAlign: 'center', lineHeight: 21 }}>تحب تحفظ التعديلات قبل ما تخرج؟</Text>
            {loading ? <ActivityIndicator color={colors.primary} /> : (
              <View style={{ gap: 10 }}>
                <Pressable onPress={handleSaveAndExit} style={{ ...theme.components.primaryButton, padding: 14 }}>
                  <Text style={{ ...theme.components.primaryButtonText, textAlign: 'center' }}>حفظ والخروج</Text>
                </Pressable>
                <Pressable onPress={handleDiscard} style={{ ...theme.components.secondaryButton, padding: 14 }}>
                  <Text style={{ ...theme.components.secondaryButtonText, textAlign: 'center' }}>تجاهل التعديلات</Text>
                </Pressable>
                <Pressable onPress={() => setExitModalVisible(false)} style={{ padding: 10 }}>
                  <Text style={{ color: colors.textSecondary, textAlign: 'center' }}>إلغاء</Text>
                </Pressable>
              </View>
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}