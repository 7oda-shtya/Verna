import { useCallback, useEffect, useState } from 'react';
import api, { getErrorMessage } from '../api';

const methods = ['VODAFONE_CASH', 'ETISALAT_CASH', 'INSTAPAY', 'BANK_ACCOUNT'];
const emptyFees = Object.fromEntries(methods.map(method => [method, { feePercent: '0', feeFixed: '0' }]));

export default function Settings() {
  const [walletRechargeEnabled, setWalletRechargeEnabled] = useState(true);
  const [fees, setFees] = useState(emptyFees);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [settingsResponse, feeResponse] = await Promise.all([
        api.get('/admin/settings'),
        api.get('/admin/wallet/fee-config'),
      ]);
      setWalletRechargeEnabled(settingsResponse.data.data.walletRechargeEnabled);
      const configs = { ...emptyFees };
      (feeResponse.data.data || []).forEach(config => {
        configs[config.method] = { feePercent: String(config.feePercent), feeFixed: String(config.feeFixed) };
      });
      setFees(configs);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadSettings(); }, [loadSettings]);

  const saveRechargeSetting = async event => {
    const enabled = event.target.checked;
    setWalletRechargeEnabled(enabled);
    setSaving('recharge');
    setError('');
    setNotice('');
    try {
      await api.patch('/admin/settings', { walletRechargeEnabled: enabled });
      setNotice('تم حفظ إعدادات الشحن.');
    } catch (requestError) {
      setWalletRechargeEnabled(!enabled);
      setError(getErrorMessage(requestError));
    } finally {
      setSaving('');
    }
  };

  const updateFee = (method, field, value) => setFees(current => ({
    ...current,
    [method]: { ...current[method], [field]: value },
  }));

  const saveFee = async method => {
    setSaving(method);
    setError('');
    setNotice('');
    try {
      await api.patch(`/admin/wallet/fee-config/${method}`, {
        feePercent: Number(fees[method].feePercent),
        feeFixed: Number(fees[method].feeFixed),
      });
      setNotice(`تم حفظ رسوم ${method}.`);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSaving('');
    }
  };

  return (
    <main className='mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6' dir='rtl'>
      <div className='flex items-center justify-between gap-3'>
        <div>
          <h2 className='text-xl font-bold'>إعدادات التطبيق ورسوم السحب</h2>
          <p className='mt-1 text-sm text-slate-400'>إدارة استقبال الشحن ورسوم طرق السحب.</p>
        </div>
        <button className='rounded-lg border border-slate-700 px-4 py-2 text-sm' onClick={loadSettings}>تحديث</button>
      </div>
      {error && <p role='alert' className='rounded-lg bg-red-950 p-3 text-red-300'>{error}</p>}
      {notice && <p role='status' className='rounded-lg bg-emerald-950 p-3 text-emerald-300'>{notice}</p>}
      {loading ? <p className='text-slate-400'>جارٍ تحميل الإعدادات...</p> : (
        <>
          <section className='rounded-xl border border-slate-800 bg-slate-900 p-5'>
            <label className='flex items-center justify-between gap-4'>
              <span><span className='block font-semibold'>تفعيل شحن المحفظة</span><span className='mt-1 block text-sm text-slate-400'>السماح للمستخدمين بإرسال طلبات شحن جديدة.</span></span>
              <input aria-label='تفعيل شحن المحفظة' className='h-5 w-5 accent-lime-400' type='checkbox' checked={walletRechargeEnabled} disabled={saving === 'recharge'} onChange={saveRechargeSetting} />
            </label>
          </section>
          <section className='space-y-4'>
            <h3 className='text-lg font-bold'>رسوم السحب</h3>
            <div className='grid gap-4 lg:grid-cols-2'>
              {methods.map(method => (
                <article className='space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-5' key={method}>
                  <h4 className='font-bold'>{method}</h4>
                  <div className='grid grid-cols-2 gap-3'>
                    <label className='space-y-2 text-sm'><span>النسبة (%)</span><input className='w-full rounded-lg border border-slate-700 bg-slate-950 p-2' type='number' min='0' step='0.01' value={fees[method].feePercent} onChange={event => updateFee(method, 'feePercent', event.target.value)} /></label>
                    <label className='space-y-2 text-sm'><span>رسوم ثابتة (ج.م)</span><input className='w-full rounded-lg border border-slate-700 bg-slate-950 p-2' type='number' min='0' step='1' value={fees[method].feeFixed} onChange={event => updateFee(method, 'feeFixed', event.target.value)} /></label>
                  </div>
                  <button className='rounded-lg bg-lime-400 px-4 py-2 font-semibold text-slate-950 disabled:opacity-60' disabled={saving === method} onClick={() => saveFee(method)}>{saving === method ? 'جارٍ الحفظ...' : 'حفظ الرسوم'}</button>
                </article>
              ))}
            </div>
          </section>
        </>
      )}
    </main>
  );
}
