import { useCallback, useEffect, useState } from 'react';
import api, { getErrorMessage } from '../api';

function DocumentLink({ label, src }) {
  if (!src) return <p className='text-sm text-slate-500'>{label}: غير مرفق</p>;
  return (
    <a className='block' href={src} target='_blank' rel='noreferrer'>
      <span className='mb-2 block text-sm text-slate-300'>{label}</span>
      <img className='h-36 w-full rounded-lg bg-slate-800 object-cover' src={src} alt={label} />
    </a>
  );
}

export default function PendingDrivers() {
  const [drivers, setDrivers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [reviewingId, setReviewingId] = useState('');
  const [error, setError] = useState('');

  const loadDrivers = useCallback(async () => {
    setError('');
    setLoading(true);
    try {
      const response = await api.get('/admin/drivers/pending');
      setDrivers(response.data.data || []);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadDrivers(); }, [loadDrivers]);

  const review = async (driver, decision) => {
    const decisionLabels = { ACTIVE: 'قبول', REJECTED: 'رفض', BANNED: 'الحظر الدائم' };
    if (!window.confirm(`هل تريد ${decisionLabels[decision]} طلب ${driver.name}؟`)) return;
    setReviewingId(driver.id);
    setError('');
    try {
      await api.patch(`/admin/drivers/${driver.id}/review`, { decision });
      setDrivers(current => current.filter(item => item.id !== driver.id));
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setReviewingId('');
    }
  };

  return (
    <main className='mx-auto max-w-7xl px-4 py-8 sm:px-6' dir='rtl'>
      <section className='mb-6 flex flex-wrap items-end justify-between gap-3'>
        <div>
          <h2 className='text-xl font-bold'>طلبات السائقين المعلقة</h2>
          <p className='mt-1 text-sm text-slate-400'>تحقق من المستندات وبيانات المركبة قبل اتخاذ القرار.</p>
        </div>
        <button className='rounded-lg border border-slate-700 px-4 py-2 text-sm hover:bg-slate-800' onClick={loadDrivers}>تحديث</button>
      </section>
      {error && <p role='alert' className='mb-5 rounded-lg bg-red-950 p-3 text-red-300'>{error}</p>}
      {loading && <p className='py-10 text-center text-slate-400'>جارٍ تحميل الطلبات...</p>}
      {!loading && drivers.length === 0 && <p className='rounded-xl border border-slate-800 bg-slate-900 p-8 text-center text-slate-400'>لا توجد طلبات معلقة.</p>}
      <div className='grid gap-5 lg:grid-cols-2'>
        {drivers.map(driver => (
          <article className='space-y-5 rounded-2xl border border-slate-800 bg-slate-900 p-5' key={driver.id}>
            <div>
              <h3 className='text-xl font-bold'>{driver.name}</h3>
              <p className='mt-1 text-sm text-slate-400'>{driver.phone} · {driver.email || 'لا يوجد بريد إلكتروني'}</p>
              <p className='mt-1 text-sm text-slate-400'>اسم المستخدم: {driver.username || '—'}</p>
            </div>
            <div className='grid gap-3 sm:grid-cols-2'>
              <DocumentLink label='رخصة القيادة' src={driver.driverLicense} />
              <DocumentLink label='الرقم القومي - الأمام' src={driver.nationalIdFront} />
              <DocumentLink label='الرقم القومي - الخلف' src={driver.nationalIdBack} />
              <DocumentLink label='صورة السيارة' src={driver.car?.picture} />
              <DocumentLink label='رخصة السيارة' src={driver.car?.licenseDocument} />
            </div>
            <p className='text-sm text-slate-300'>السيارة: {driver.car?.model || '—'} · اللوحة: {driver.car?.plateNumber || '—'} · المقاعد: {driver.car?.seats || '—'}</p>
            <div className='grid gap-2 sm:grid-cols-3'>
              <button className='rounded-lg bg-lime-400 px-3 py-3 font-bold text-slate-950 disabled:opacity-60' disabled={reviewingId === driver.id} onClick={() => review(driver, 'ACTIVE')}>قبول · ACTIVE</button>
              <button className='rounded-lg bg-amber-600 px-3 py-3 font-bold text-white disabled:opacity-60' disabled={reviewingId === driver.id} onClick={() => review(driver, 'REJECTED')}>رفض · REJECTED</button>
              <button className='rounded-lg bg-red-800 px-3 py-3 font-bold text-white disabled:opacity-60' disabled={reviewingId === driver.id} onClick={() => review(driver, 'BANNED')}>حظر دائم · BANNED</button>
            </div>
          </article>
        ))}
      </div>
    </main>
  );
}
