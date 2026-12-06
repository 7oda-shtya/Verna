import React, { useEffect } from 'react';
import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/useTheme';

type ToastProps = {
  message?: string;
  visible?: boolean;
  onHide?: () => void;
  duration?: number;
  type?: 'success' | 'error' | 'info';
};

const ICONS = {
  success: 'checkmark-circle',
  error: 'alert-circle',
  info: 'information-circle',
} as const;

export default function Toast({ message, visible = Boolean(message), onHide, duration = 3200, type = 'success' }: ToastProps) {
  const { theme } = useTheme();
  const { colors } = theme;
  useEffect(() => {
    if (!visible) return undefined;
    const timer = setTimeout(() => onHide?.(), duration);
    return () => clearTimeout(timer);
  }, [duration, onHide, visible]);

  if (!visible || !message) return null;

  const color = type === 'error' ? colors.error : type === 'info' ? colors.primary : colors.success;
  return (
    <View
      accessibilityRole='alert'
      style={{
        position: 'absolute',
        zIndex: 100,
        top: 56,
        alignSelf: 'center',
        maxWidth: '92%',
        flexDirection: 'row-reverse',
        alignItems: 'center',
        gap: 8,
        paddingHorizontal: 18,
        paddingVertical: 12,
        borderRadius: 999,
        backgroundColor: colors.surfaceElevated,
        borderColor: colors.border,
        borderWidth: theme.borderWidths.subtle,
        ...theme.shadows.floating,
      }}>
      <Ionicons name={ICONS[type]} size={20} color={color} />
      <Text style={{ ...theme.typography.body, color: colors.textPrimary, fontWeight: '700' }}>{message}</Text>
    </View>
  );
}
