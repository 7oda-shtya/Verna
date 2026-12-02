import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import axios from 'axios';
import App from './App';

jest.mock('axios', () => {
  const instance = {
    get: jest.fn(),
    post: jest.fn(),
    patch: jest.fn(),
    interceptors: {
      request: { use: jest.fn() },
      response: { use: jest.fn() },
    },
  };
  return {
    __esModule: true,
    default: { create: jest.fn(() => instance) },
  };
});

const api = axios.create.mock.results[0].value;

beforeEach(() => {
  localStorage.clear();
  api.get.mockReset();
  api.post.mockReset();
  api.patch.mockReset();
  window.confirm = jest.fn(() => true);
});

test('renders the admin sign-in form', () => {
  render(<App />);

  expect(screen.getByRole('heading', { name: 'تسجيل دخول الإدارة' })).toBeInTheDocument();
  expect(screen.getByLabelText('رقم الهاتف')).toBeInTheDocument();
  expect(screen.getByLabelText('كلمة السر')).toBeInTheDocument();
});

test('loads and displays pending drivers from the API', async () => {
  localStorage.setItem('verna-admin-token', 'admin-token');
  api.get.mockResolvedValue({
    data: {
      data: [{
        id: 'driver-1',
        name: 'سائق تجريبي',
        phone: '01000000000',
        driverLicense: 'https://example.test/license.jpg',
        car: { model: 'Sedan', plateNumber: 'ABC 123', seats: 4 },
      }],
    },
  });

  render(<App />);

  expect(await screen.findByRole('heading', { name: 'سائق تجريبي' })).toBeInTheDocument();
  expect(api.get).toHaveBeenCalledWith('/admin/drivers/pending');
  expect(screen.getByRole('img', { name: 'رخصة القيادة' })).toHaveAttribute('src', 'https://example.test/license.jpg');
});

test('PATCHes the driver review decision after confirmation', async () => {
  localStorage.setItem('verna-admin-token', 'admin-token');
  api.get.mockResolvedValue({
    data: { data: [{ id: 'driver-2', name: 'سائق آخر', phone: '01111111111' }] },
  });
  api.patch.mockResolvedValue({ data: { success: true } });

  render(<App />);

  fireEvent.click(await screen.findByRole('button', { name: 'قبول · ACTIVE' }));

  await waitFor(() => {
    expect(api.patch).toHaveBeenCalledWith('/admin/drivers/driver-2/review', { decision: 'ACTIVE' });
  });
  expect(window.confirm).toHaveBeenCalled();
  await waitFor(() => {
    expect(screen.queryByRole('heading', { name: 'سائق آخر' })).not.toBeInTheDocument();
  });
});

test.each([
  ['ordinary rejection', 'رفض · REJECTED', 'REJECTED'],
  ['permanent ban', 'حظر دائم · BANNED', 'BANNED'],
])('PATCHes %s as its distinct driver decision', async (action, buttonName, decision) => {
  localStorage.setItem('verna-admin-token', 'admin-token');
  api.get.mockResolvedValue({
    data: { data: [{ id: 'driver-3', name: 'سائق للمراجعة', phone: '01222222222' }] },
  });
  api.patch.mockResolvedValue({ data: { success: true } });

  render(<App />);

  fireEvent.click(await screen.findByRole('button', { name: buttonName }));

  await waitFor(() => {
    expect(api.patch).toHaveBeenCalledWith('/admin/drivers/driver-3/review', { decision });
  });
  expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining(action === 'ordinary rejection' ? 'رفض' : 'الحظر الدائم'));
});
