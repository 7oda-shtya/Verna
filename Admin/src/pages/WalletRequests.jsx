import { useCallback, useEffect, useState } from 'react';
import api, { getErrorMessage } from '../api';

function RequestCard({ request, type, onReview, reviewingId }) {
  const withdrawal = type === 'withdrawal';
  return (
    <article className='space-y-3 rounded-xl border border-slate-800 bg-slate-900 p-5'>
      <div className='flex flex-wrap justify-between gap-2'>
        <h3 className='font-bold'>{request.user?.name || 'مستخدم'} · {withdrawal ? 'سحب' : 'شحن'}</h3>
        <span className='text-lime-300'>{request.amount} ج.م</span>
      </div>
      <p className='text-sm text-slate-400'>الهاتف: {request.user?.phone || '—'} · رقم الطلب: {request.id}</p>
      {withdrawal ? (
        <div className='text-sm text-slate-300'>
          <p>الطريقة: {request.method}</p>
          <p>بيانات التحويل: {request.destinationDetails}</p>
          <p>الرسوم: {request.feeAmount} ج.م · الصافي: {request.netAmount} ج.م</p>
        </div>
      ) : request.proof ? <a className='text-sm text-sky-300 underline' href={request.proof} target='_blank' rel='noreferrer'>عرض إثبات الشحن</a> : null}
      <p className='text-xs text-slate-500'>{new Date(request.createdAt).toLocaleString('ar-EG')}</p>
      <div className='flex gap-2'>
        <button className='rounded-lg bg-lime-400 px-4 py-2 font-semibold text-slate-950 disabled:opacity-60' disabled={reviewingId === request.id} onClick={() => onReview(request, type, 'APPROVED')}>موافقة</button>
        <button className='rounded-lg bg-red-800 px-4 py-2 font-semibold disabled:opacity-60' disabled={reviewingId === request.id} onClick={() => onReview(request, type, 'REJECTED')}>رفض</button>
      </div>
    </article>
  );
}

export default function WalletRequests() {
  const [requests, setRequests] = useState({ recharges: [], withdrawals: [] });
  const [loading, setLoading] = useState(true);
  const [reviewingId, setReviewingId] = useState('');
  const [error, setError] = useState('');

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await api.get('/admin/wallet/requests');
      setRequests(response.data.data || { recharges: [], withdrawals: [] });
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadRequests(); }, [loadRequests]);

  const review = async (request, type, status) => {
    if (type === 'withdrawal' && !window.confirm(`تأكيد ${status === 'APPROVED' ? 'الموافقة على' : 'رفض'} طلب السحب بمبلغ ${request.amount} ج.م؟`)) return;
    setReviewingId(request.id);
    setError('');
    try {
      await api.patch(`/admin/wallet/requests/${type}/${request.id}`, { status });
      await loadRequests();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setReviewingId('');
    }
  };

  return (
    <main className='mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6' dir='rtl'>
      <div className='flex items-center justify-between gap-3'>
        <div>
          <h2 className='text-xl font-bold'>طلبات المحفظة المعلقة</h2>
          <p className='mt-1 text-sm text-slate-400'>تتطلب قرارات السحب تأكيدًا قبل الإرسال.</p>
        </div>
        <button className='rounded-lg border border-slate-700 px-4 py-2 text-sm hover:bg-slate-800' onClick={loadRequests}>تحديث</button>
      </div>
      {error && <p role='alert' className='rounded-lg bg-red-950 p-3 text-red-300'>{error}</p>}
      {loading && <p className='py-5 text-center text-slate-400'>جارٍ تحميل الطلبات...</p>}
      {!loading && (
        <>
          {[
            { key: 'recharges', type: 'recharge', title: 'طلبات الشحن' },
            { key: 'withdrawals', type: 'withdrawal', title: 'طلبات السحب' },
          ].map(group => (
            <section className='space-y-4' key={group.key}>
              <h3 className='text-lg font-bold'>{group.title} ({requests[group.key].length})</h3>
              {requests[group.key].length ? <div className='grid gap-4 lg:grid-cols-2'>{requests[group.key].map(request => <RequestCard key={request.id} request={request} type={group.type} onReview={review} reviewingId={reviewingId} />)}</div> : <p className='rounded-xl border border-slate-800 p-5 text-sm text-slate-400'>لا توجد طلبات.</p>}
            </section>
          ))}
        </>
      )}
    </main>
  );
}
