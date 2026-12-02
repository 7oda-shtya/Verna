import axios from 'axios';
import * as SecureStore from 'expo-secure-store';
import store from '../redux/store';

const configuredOrigin = process.env.EXPO_PUBLIC_API_URL;

if (!configuredOrigin) {
  throw new Error('EXPO_PUBLIC_API_URL is not configured. Set it in .env.local or the selected EAS environment.');
}

export const SERVER_ORIGIN = configuredOrigin.replace(/\/+$/, '');

const AUTH_INPUT_ENDPOINTS = new Set([
  '/client/auth/login', '/driver/auth/login',
  '/client/auth/register', '/driver/auth/register',
  '/auth/otp/request', '/auth/otp/verify', '/auth/password/reset',
  '/client/auth/password', '/driver/auth/password',
  '/client/auth/account', '/driver/auth/account',
]);
let loggingOut = false;

const client = axios.create({
  baseURL: `${SERVER_ORIGIN}/api`,
  timeout: 10000,
  headers: { 'ngrok-skip-browser-warning': 'true' },
});

client.interceptors.request.use(async config => {
  const token = await SecureStore.getItemAsync('authToken');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

client.interceptors.response.use(response => response, async error => {
  const url = error.config?.url?.split('?')[0];
  if (error.response?.status === 401 && !AUTH_INPUT_ENDPOINTS.has(url) && !loggingOut) {
    loggingOut = true;
    try {
      const { disconnectSocket } = await import('../client/services/socket.service');
      disconnectSocket();
      const logout = process.env.APP_VARIANT === 'driver'
        ? require('../redux/slices/driver/authSlice').logout
        : require('../redux/slices/client/authSlice').logout;
      await store.dispatch(logout());
    } finally {
      loggingOut = false;
    }
  }
  return Promise.reject(error);
});

export default client;
