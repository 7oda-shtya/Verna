import 'dotenv/config';
import { createServer } from 'http';
import app, { setMigrationsStatus } from './src/app.js';
import { initializeSocket } from './src/socket/index.js';
import { initializeWhatsApp } from './src/services/whatsappService.js';
import { rehydrateTripTimers } from './src/services/tripLifecycle.service.js';
import { prisma } from './src/db.js';
import './src/jobs/weeklyLeaderboard.job.js';
import './src/jobs/weeklyReputation.job.js';
import './src/jobs/tripExpiration.job.js';

const PORT = process.env.PORT || 5000;
const httpServer = createServer(app);

initializeSocket(httpServer);
initializeWhatsApp().catch(error => console.error('تعذر بدء خدمة WhatsApp:', error.message));

/**
 * يتحقق عند بدء التشغيل من وجود الأعمدة الحرجة عبر information_schema.
 * الأعمدة المراقَبة:
 *   - Trip.acceptedAt, Trip.vehicleCategory  — migration: 20261210100000_add_trip_accepted_at
 *   - Message.readAt                         — migration: 20261204120000_add_chat_reads_and_notification_data
 *   - Notification.data                      — migration: 20261204120000_add_chat_reads_and_notification_data
 * إذا كان أي منها مفقوداً فالـ migration لم تُنفَّذ بعد في بيئة الإنتاج.
 */
async function checkMigrations() {
  try {
    const rows = await prisma.$queryRaw`
      SELECT table_name, column_name
      FROM information_schema.columns
      WHERE (table_name = 'Trip'         AND column_name IN ('acceptedAt', 'vehicleCategory'))
         OR (table_name = 'Message'      AND column_name IN ('readAt'))
         OR (table_name = 'Notification' AND column_name IN ('data'))
    `;
    // بناء مجموعة "table.column" من النتائج الفعلية
    const found = new Set(rows.map(r => `${r.table_name}.${r.column_name}`));
    const expected = [
      'Trip.acceptedAt',
      'Trip.vehicleCategory',
      'Message.readAt',
      'Notification.data',
    ];
    const missing = expected.filter(key => !found.has(key));
    if (missing.length > 0) {
      console.error(
        `[startup] Pending Prisma migrations: run npx prisma migrate deploy` +
        ` (missing columns: ${missing.join(', ')})`
      );
      setMigrationsStatus('pending', missing);
    } else {
      setMigrationsStatus('ok', []);
    }
  } catch (err) {
    console.error('[startup] Migration check failed:', err.message);
    setMigrationsStatus('pending', []);
  }
}

httpServer.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
  checkMigrations().catch(err => console.error('[startup] checkMigrations error:', err));
  rehydrateTripTimers().catch(error => console.error('تعذر إعادة تحميل مؤقتات الرحلات:', error));
});
