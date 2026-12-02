import { useCallback, useEffect, useState } from 'react';
import api, { getErrorMessage } from '../api';

const initialForm = { userId: '', type: 'FREE_RIDE', value: '', description: '', validDays: '' };

export default function Coupons() {
  const [coupons, setCoupons] = useState([]);
  const [form, setForm] = useState(initialForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadCoupons = useCallback(async () => {
    setLoading(true);
    try {
      const response = await api.get('/admin/coupons');
      setCoupons(response.data.data || []);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadCoupons(); }, [loadCoupons]);

  const updateForm = event => setForm(current => ({ ...current, [event.target.name]: event.target.value }));

  const createCoupon = async event => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    const body = {
      userId: form.userId.trim(),
      type: form.type,
      value: form.type === 'FIXED_AMOUNT' ? Number(form.value) : 0,
      description: form.description.trim(),
      ...(form.validDays ? { validDays: Number(form.validDays) } : {}),
    };
    try {
      await api.post('/admin/coupons', body);
      setForm(initialForm);
      setNotice('تم إنشاء الكوبون وإرساله للمستخدم.');
      await loadCoupons();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className='mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6' dir='rtl'>
      <section>
        <h2 className='text-xl font-bold'>إصدار كوبون خاص</h2>
        <form className='mt-4 grid gap-4 rounded-xl border border-slate-800 bg-slate-900 p-5 sm:grid-cols-2' onSubmit={createCoupon}>
          <label className='space-y-2 text-sm'><span>معرّف المستخدم</span><input className='w-full rounded-lg border border-slate-700 bg-slate-950 p-2' name='userId' value={form.userId} onChange={updateForm} required /></label>
          <label className='space-y-2 text-sm'><span>نوع الكوبون</span><select className='w-full rounded-lg border border-slate-700 bg-slate-950 p-2' name='type' value={form.type} onChange={updateForm}><option value='FREE_RIDE'>رحلة مجانية</option><option value='FIXED_AMOUNT'>خصم بمبلغ ثابت</option></select></label>
          {form.type === 'FIXED_AMOUNT' && <label className='space-y-2 text-sm'><span>قيمة الخصم (ج.م)</span><input className='w-full rounded-lg border border-slate-700 bg-slate-950 p-2' type='number' min='1' step='1' name='value' value={form.value} onChange={updateForm} required /></label>}
          <label className='space-y-2 text-sm'><span>الصلاحية بالأيام (اختياري)</span><input className='w-full rounded-lg border border-slate-700 bg-slate-950 p-2' type='number' min='1' step='1' name='validDays' value={form.validDays} onChange={updateForm} /></label>
          <label className='space-y-2 text-sm sm:col-span-2'><span>الوصف (اختياري)</span><input className='w-full rounded-lg border border-slate-700 bg-slate-950 p-2' name='description' value={form.description} onChange={updateForm} /></label>
          <button className='rounded-lg bg-lime-400 px-4 py-3 font-bold text-slate-950 disabled:opacity-60 sm:col-span-2' disabled={saving}>{saving ? 'جارٍ الإصدار...' : 'إصدار الكوبون'}</button>
        </form>
      </section>
      {error && <p role='alert' className='rounded-lg bg-red-950 p-3 text-red-300'>{error}</p>}
      {notice && <p role='status' className='rounded-lg bg-emerald-950 p-3 text-emerald-300'>{notice}</p>}
      <section className='space-y-4'>
        <div className='flex items-center justify-between'>
          <h2 className='text-xl font-bold'>الكوبونات الخاصة</h2>
          <button className='rounded-lg border border-slate-700 px-4 py-2 text-sm' onClick={loadCoupons}>تحديث</button>
        </div>
        {loading && <p className='text-slate-400'>جارٍ تحميل الكوبونات...</p>}
        {!loading && coupons.length === 0 && <p className='rounded-xl border border-slate-800 p-6 text-slate-400'>لا توجد كوبونات.</p>}
        {coupons.length > 0 && <div className='overflow-x-auto rounded-xl border border-slate-800'><table className='w-full min-w-[640px] text-right text-sm'><thead className='bg-slate-900 text-slate-300'><tr><th className='p-3'>الكود</th><th className='p-3'>المستخدم</th><th className='p-3'>النوع</th><th className='p-3'>القيمة</th><th className='p-3'>الصلاحية</th><th className='p-3'>الحالة</th></tr></thead><tbody>{coupons.map(coupon => <tr className='border-t border-slate-800' key={coupon.id}><td className='p-3 font-mono'>{coupon.code}</td><td className='p-3'>{coupon.user?.name || coupon.user?.phone || coupon.userId || '—'}</td><td className='p-3'>{coupon.type}</td><td className='p-3'>{coupon.value}</td><td className='p-3'>{coupon.validUntil ? new Date(coupon.validUntil).toLocaleDateString('ar-EG') : 'غير محدودة'}</td><td className='p-3'>{coupon.usedAt ? 'مستخدم' : 'متاح'}</td></tr>)}</tbody></table></div>}
      </section>
    </main>
  );
}
