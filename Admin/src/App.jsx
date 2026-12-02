import { useCallback, useEffect, useState } from 'react';
import api, { setUnauthorizedHandler } from './api';
import SignIn from './pages/SignIn';
import PendingDrivers from './pages/PendingDrivers';
import WalletRequests from './pages/WalletRequests';
import Reports from './pages/Reports';
import SuggestedLocations from './pages/SuggestedLocations';
import Coupons from './pages/Coupons';
import Settings from './pages/Settings';

const TOKEN_KEY = 'verna-admin-token';

const sections = [
  { id: 'drivers', label: 'السائقون', Component: PendingDrivers },
  { id: 'wallet', label: 'طلبات المحفظة', Component: WalletRequests },
  { id: 'reports', label: 'البلاغات', Component: Reports },
  { id: 'locations', label: 'المواقع المقترحة', Component: SuggestedLocations },
  { id: 'coupons', label: 'الكوبونات', Component: Coupons },
  { id: 'settings', label: 'الإعدادات', Component: Settings },
];

export default function App() {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY));
  const [activeSection, setActiveSection] = useState('drivers');

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    setToken(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    return () => setUnauthorizedHandler(() => {});
  }, [logout]);

  const signIn = async credentials => {
    const response = await api.post('/admin/auth/login', credentials);
    localStorage.setItem(TOKEN_KEY, response.data.data.token);
    setToken(response.data.data.token);
  };

  if (!token) return <SignIn onSubmit={signIn} />;

  const selectedSection = sections.find(section => section.id === activeSection) || sections[0];
  const Page = selectedSection.Component;

  return (
    <div className='min-h-screen bg-slate-950 text-slate-100'>
      <header className='border-b border-slate-800 bg-slate-900'>
        <div className='mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-5 sm:px-6'>
          <div>
            <p className='text-sm font-semibold text-lime-400'>VERNA · ADMIN</p>
            <h1 className='mt-1 text-xl font-bold sm:text-2xl'>{selectedSection.label}</h1>
          </div>
          <button className='rounded-lg border border-slate-700 px-4 py-2 text-sm hover:bg-slate-800' onClick={logout}>
            تسجيل الخروج
          </button>
        </div>
        <nav aria-label='أقسام لوحة الإدارة' className='mx-auto flex max-w-7xl gap-2 overflow-x-auto px-4 pb-4 sm:px-6'>
          {sections.map(section => (
            <button
              aria-current={activeSection === section.id ? 'page' : undefined}
              className={`shrink-0 rounded-lg px-4 py-2 text-sm ${activeSection === section.id ? 'bg-lime-400 font-bold text-slate-950' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
              key={section.id}
              onClick={() => setActiveSection(section.id)}
            >
              {section.label}
            </button>
          ))}
        </nav>
      </header>
      <Page />
    </div>
  );
}
