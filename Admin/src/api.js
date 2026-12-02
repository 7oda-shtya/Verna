import axios from 'axios';

const TOKEN_KEY = 'verna-admin-token';
const api = axios.create({
  baseURL: process.env.REACT_APP_API_URL || 'http://localhost:5000/api',
});

let unauthorizedHandler = () => {};

api.interceptors.request.use(config => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  response => response,
  error => {
    if (error.response?.status === 401 && !error.config?.url?.includes('/admin/auth/login')) {
      localStorage.removeItem(TOKEN_KEY);
      unauthorizedHandler();
    }
    return Promise.reject(error);
  }
);

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}

export function getErrorMessage(error) {
  return error.response?.data?.message || 'حدث خطأ، يرجى المحاولة مرة أخرى.';
}

export default api;
