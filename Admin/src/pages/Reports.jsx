import { useCallback, useEffect, useState } from 'react';
import api, { getErrorMessage } from '../api';

const reportTabs = [
  { status: 'pending', label: 'معلقة' },
  { status: 'accepted', label: 'مقبولة' },
  { status: 'rejected', label: 'مرفوضة' },
];

export default function Reports() {
  const [status, setStatus] = useState('pending');
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [reviewingId, setReviewingId] = useState('');
  const [error, setError] = useState('');

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await api.get(`/admin/reports/${status}`);
      setReports(response.data.data || []);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => { loadReports(); }, [loadReports]);

  const review = async (report, decision) => {
    if (!window.confirm(`تأكيد ${decision === 'ACCEPTED' ? 'قبول' : 'رفض'} البلاغ؟`)) return;
    setReviewingId(report.id);
    setError('');
    try {
      await api.patch(`/admin/reports/${report.id}/check`, { status: decision });
      await loadReports();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setReviewingId('');
    }
  };

  return (
    <main className='mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6' dir='rtl'>
      <div>
        <h2 className='text-xl font-bold'>مراجعة البلاغات</h2>
        <div className='mt-4 flex flex-wrap gap-2'>
          {reportTabs.map(tab => <button className={`rounded-lg px-4 py-2 text-sm ${status === tab.status ? 'bg-lime-400 font-bold text-slate-950' : 'bg-slate-800 text-slate-300'}`} key={tab.status} onClick={() => setStatus(tab.status)}>{tab.label}</button>)}
          <button className='rounded-lg border border-slate-700 px-4 py-2 text-sm' onClick={loadReports}>تحديث</button>
        </div>
      </div>
      {error && <p role='alert' className='rounded-lg bg-red-950 p-3 text-red-300'>{error}</p>}
      {loading && <p className='py-8 text-center text-slate-400'>جارٍ تحميل البلاغات...</p>}
      {!loading && reports.length === 0 && <p className='rounded-xl border border-slate-800 p-8 text-center text-slate-400'>لا توجد بلاغات في هذا القسم.</p>}
      <div className='grid gap-4 lg:grid-cols-2'>
        {reports.map(report => (
          <article className='space-y-3 rounded-xl border border-slate-800 bg-slate-900 p-5' key={report.id}>
            <div className='flex flex-wrap justify-between gap-2'>
              <h3 className='font-bold'>بلاغ رقم {report.id}</h3>
              <span className='text-sm text-slate-400'>{report.status}</span>
            </div>
            <p className='text-sm text-slate-300'>المبلّغ: {report.reporterId || report.reporterName || '—'} · المبلّغ عنه: {report.reportedId || '—'}</p>
            {report.tripId && <p className='text-sm text-slate-400'>رقم الرحلة: {report.tripId}</p>}
            <p className='whitespace-pre-wrap text-sm text-slate-300'>{report.reason || report.description || 'لا يوجد وصف للبلاغ.'}</p>
            {report.attachment && <a className='text-sm text-sky-300 underline' href={report.attachment} target='_blank' rel='noreferrer'>عرض المرفق</a>}
            <p className='text-xs text-slate-500'>{report.createdAt ? new Date(report.createdAt).toLocaleString('ar-EG') : ''}</p>
            {status === 'pending' && <div className='flex gap-2'>
              <button className='rounded-lg bg-lime-400 px-4 py-2 font-semibold text-slate-950 disabled:opacity-60' disabled={reviewingId === report.id} onClick={() => review(report, 'ACCEPTED')}>قبول البلاغ</button>
              <button className='rounded-lg bg-red-800 px-4 py-2 font-semibold disabled:opacity-60' disabled={reviewingId === report.id} onClick={() => review(report, 'REJECTED')}>رفض البلاغ</button>
            </div>}
          </article>
        ))}
      </div>
    </main>
  );
}
