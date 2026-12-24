const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const startOfDay = date => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
const dayDiffOf = (date, now) => Math.round((startOfDay(now) - startOfDay(date)) / DAY);
const unit = (n, one, two, few, many) => (n === 1 ? one : n === 2 ? two : n <= 10 ? `${n} ${few}` : `${n} ${many}`);
const timeOfDay = date => date.toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' });

export function formatNotificationTime(value, now = new Date()) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const diff = Math.max(0, now.getTime() - date.getTime());
  if (diff < MINUTE) return 'الآن';
  if (diff < HOUR) return `منذ ${unit(Math.floor(diff / MINUTE), 'دقيقة', 'دقيقتين', 'دقائق', 'دقيقة')}`;
  const days = dayDiffOf(date, now);
  if (days <= 0) return `منذ ${unit(Math.floor(diff / HOUR), 'ساعة', 'ساعتين', 'ساعات', 'ساعة')}`;
  if (days === 1) return `أمس الساعة ${timeOfDay(date)}`;
  if (days < 7) return `${date.toLocaleDateString('ar-EG', { weekday: 'long' })} الساعة ${timeOfDay(date)}`;
  const dateOptions = date.getFullYear() === now.getFullYear()
    ? { day: 'numeric', month: 'long' }
    : { day: 'numeric', month: 'long', year: 'numeric' };
  return `${date.toLocaleDateString('ar-EG', dateOptions)} الساعة ${timeOfDay(date)}`;
}

export function groupNotificationsByDay(items, now = new Date()) {
  const time = item => new Date(item.createdAt).getTime() || 0;
  const sorted = [...items].sort((a, b) => time(b) - time(a) || String(b.id).localeCompare(String(a.id)));
  const buckets = { 'اليوم': [], 'أمس': [], 'هذا الأسبوع': [], 'أقدم': [] };
  for (const item of sorted) {
    const created = new Date(item.createdAt);
    const days = Number.isNaN(created.getTime()) ? 99 : dayDiffOf(created, now);
    buckets[days <= 0 ? 'اليوم' : days === 1 ? 'أمس' : days < 7 ? 'هذا الأسبوع' : 'أقدم'].push(item);
  }
  return Object.entries(buckets).filter(([, data]) => data.length).map(([title, data]) => ({ title, data }));
}