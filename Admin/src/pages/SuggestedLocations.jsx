import { useCallback, useEffect, useState } from 'react';
import api, { getErrorMessage } from '../api';

export default function SuggestedLocations() {
  const [locations, setLocations] = useState([]);
  const [importance, setImportance] = useState({});
  const [loading, setLoading] = useState(true);
  const [reviewingId, setReviewingId] = useState('');
  const [error, setError] = useState('');

  const loadLocations = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await api.get('/admin/suggested-locations');
      setLocations(response.data.data || []);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadLocations(); }, [loadLocations]);

  const review = async (location, decision) => {
    if (!window.confirm(`تأكيد ${decision === 'APPROVED' ? 'قبول' : 'رفض'} اقتراح «${location.name}»؟`)) return;
    setReviewingId(location.id);
    setError('');
    const body = { decision };
    if (decision === 'APPROVED' && importance[location.id] !== '' && importance[location.id] != null) {
      body.importance = Number(importance[location.id]);
    }
    try {
      await api.patch(`/admin/suggested-locations/${location.id}`, body);
      setLocations(current => current.filter(item => item.id !== location.id));
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setReviewingId('');
    }
  };

  return (
    <main className='mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6' dir='rtl'>
      <div className='flex items-center justify-between gap-3'>
        <div>
          <h2 className='text-xl font-bold'>اقتراحات المواقع المعلقة</h2>
          <p className='mt-1 text-sm text-slate-400'>قبول الموقع يضيفه إلى قائمة المواقع المتاحة.</p>
        </div>
        <button className='rounded-lg border border-slate-700 px-4 py-2 text-sm' onClick={loadLocations}>تحديث</button>
      </div>
      {error && <p role='alert' className='rounded-lg bg-red-950 p-3 text-red-300'>{error}</p>}
      {loading && <p className='py-8 text-center text-slate-400'>جارٍ تحميل الاقتراحات...</p>}
      {!loading && locations.length === 0 && <p className='rounded-xl border border-slate-800 p-8 text-center text-slate-400'>لا توجد اقتراحات معلقة.</p>}
      <div className='grid gap-4 lg:grid-cols-2'>
        {locations.map(location => (
          <article className='space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-5' key={location.id}>
            <div>
              <h3 className='text-lg font-bold'>{location.name}</h3>
              <p className='mt-1 text-sm text-slate-400'>الإحداثيات: {location.lat}, {location.lng}</p>
              <p className='mt-1 text-xs text-slate-500'>صاحب الاقتراح: {location.suggestedById || '—'}</p>
            </div>
            <label className='block space-y-2 text-sm'>
              <span>الأهمية (اختياري)</span>
              <input aria-label={`أهمية ${location.name}`} className='w-full rounded-lg border border-slate-700 bg-slate-950 p-2' type='number' value={importance[location.id] ?? ''} onChange={event => setImportance(current => ({ ...current, [location.id]: event.target.value }))} />
            </label>
            <div className='flex gap-2'>
              <button className='rounded-lg bg-lime-400 px-4 py-2 font-semibold text-slate-950 disabled:opacity-60' disabled={reviewingId === location.id} onClick={() => review(location, 'APPROVED')}>قبول</button>
              <button className='rounded-lg bg-red-800 px-4 py-2 font-semibold disabled:opacity-60' disabled={reviewingId === location.id} onClick={() => review(location, 'REJECTED')}>رفض</button>
            </div>
          </article>
        ))}
      </div>
    </main>
  );
}
