import React, { Component } from 'react';
import { Pressable, Text, View } from 'react-native';

export default class ErrorBoundary extends Component {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error('Unhandled app navigation error:', error, info.componentStack);
  }

  retry = () => this.setState({ hasError: false });

  render() {
    const { children, theme } = this.props;
    if (!this.state.hasError) return children;

    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: theme.colors.background }}>
        <Text style={{ ...theme.typography.title, color: theme.colors.textPrimary, textAlign: 'center' }}>
          حدث خطأ غير متوقع
        </Text>
        <Text style={{ ...theme.typography.body, color: theme.colors.textSecondary, textAlign: 'center', marginTop: 10 }}>
          تعذر عرض الشاشة. حاول مرة أخرى.
        </Text>
        <Pressable
          accessibilityRole='button'
          onPress={this.retry}
          style={{ ...theme.components.primaryButton, minWidth: 150, alignItems: 'center', paddingHorizontal: 20, paddingVertical: 13, marginTop: 20 }}>
          <Text style={{ ...theme.components.primaryButtonText }}>إعادة المحاولة</Text>
        </Pressable>
      </View>
    );
  }
}
