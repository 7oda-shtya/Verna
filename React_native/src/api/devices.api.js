import client from './client';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const registerPushTokenRequest = async token => {
  const response = await client.post('/devices/push-token', { token });
  await AsyncStorage.setItem('pushToken', token);
  return response;
};

export const removePushTokenRequest = async () => {
  const token = await AsyncStorage.getItem('pushToken');
  if (token) await client.delete('/devices/push-token', { data: { token } });
  await AsyncStorage.removeItem('pushToken');
};
