import React, { Component } from 'react';
import { Pressable, Text, View } from 'react-native';

export default class ErrorBoundary extends Component {
  state = { hasError: false, error: null, info: null };

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    console.error('Unhandled app navigation error:', error, info.componentStack);
    this.setState({ info });
  }

  retry = () => this.setState({ hasError: false, error: null, info: null });

  back = () => {
    this.retry();
    this.props.onBack();
  };

  render() {
    const { children, theme, onBack } = this.props;
    if (!this.state.hasError) return children;

    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: theme.colors.background }}>
        <Text style={{ ...theme.typography.title, color: theme.colors.textPrimary, textAlign: 'center' }}>
          حدث خطأ غير متوقع
        </Text>
        <Text style={{ ...theme.typography.body, color: theme.colors.textSecondary, textAlign: 'center', marginTop: 10 }}>
          تعذر عرض الشاشة. حاول مرة أخرى.
        </Text>
        {(__DEV__ || process.env.EXPO_PUBLIC_SHOW_ERROR_DETAILS === '1') && (
          <Text selectable numberOfLines={12} style={{ ...theme.typography.caption, color: theme.colors.error, marginTop: 14 }}>
            {String(this.state.error?.message || this.state.error)}{'\n'}{String(this.state.info?.componentStack || '').slice(0, 500)}
          </Text>
        )}
        <Pressable
          accessibilityRole='button'
          onPress={this.retry}
          style={{ ...theme.components.primaryButton, minWidth: 150, alignItems: 'center', paddingHorizontal: 20, paddingVertical: 13, marginTop: 20 }}>
          <Text style={{ ...theme.components.primaryButtonText }}>إعادة المحاولة</Text>
        </Pressable>
        {onBack && (
          <Pressable
            accessibilityRole='button'
            onPress={this.back}
            style={{ ...theme.components.secondaryButton, minWidth: 150, alignItems: 'center', paddingHorizontal: 20, paddingVertical: 13, marginTop: 10 }}>
            <Text style={{ ...theme.components.secondaryButtonText }}>رجوع</Text>
          </Pressable>
        )}
      </View>
    );
  }
}
