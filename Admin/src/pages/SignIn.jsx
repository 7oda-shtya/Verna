import { useState } from 'react';
import { getErrorMessage } from '../api';

export default function SignIn({ onSubmit }) {
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async event => {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      await onSubmit({ phone: phone.trim(), password });
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className='flex min-h-screen items-center justify-center bg-slate-950 px-4 text-white' dir='rtl'>
      <form className='w-full max-w-md space-y-5 rounded-2xl border border-slate-800 bg-slate-900 p-8 shadow-xl' onSubmit={submit}>
        <div>
          <p className='text-sm font-semibold text-lime-400'>VERNA · ADMIN</p>
          <h1 className='mt-2 text-2xl font-bold'>تسجيل دخول الإدارة</h1>
          <p className='mt-2 text-sm text-slate-400'>سجّل الدخول لإدارة طلبات ومحتوى Verna.</p>
        </div>
        {error && <p role='alert' className='rounded-lg bg-red-950 p-3 text-sm text-red-300'>{error}</p>}
        <label className='block space-y-2 text-sm'>
          <span>رقم الهاتف</span>
          <input className='w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-white' value={phone} onChange={event => setPhone(event.target.value)} autoComplete='username' required />
        </label>
        <label className='block space-y-2 text-sm'>
          <span>كلمة السر</span>
          <input className='w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-white' type='password' value={password} onChange={event => setPassword(event.target.value)} autoComplete='current-password' required />
        </label>
        <button className='w-full rounded-lg bg-lime-400 p-3 font-bold text-slate-950 disabled:opacity-60' disabled={loading}>
          {loading ? 'جارٍ تسجيل الدخول...' : 'تسجيل الدخول'}
        </button>
      </form>
    </main>
  );
}
