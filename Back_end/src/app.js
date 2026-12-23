import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import routes from './routes/index.js';
import { errorHandler } from './middlewares/errorHandler.middleware.js';
import whatsappRoutes from './routes/whatsapp.routes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

app.set('trust proxy', 1);

// CORS configuration matching Socket.IO configuration
const corsOptions = {
  origin: process.env.CLIENT_ORIGIN?.split(',').map(value => value.trim()) || '*',
  methods: ['GET', 'POST', 'PATCH', 'DELETE', 'PUT', 'OPTIONS'],
  credentials: true,
};

app.use(cors(corsOptions));
app.use(express.json({ limit: '2mb' }));
app.use(
  '/fonts',
  express.static(path.join(__dirname, '../public/fonts'), {
    setHeaders: res => res.setHeader('Content-Type', 'application/x-protobuf'),
  }),
);
app.get('/privacy', (req, res) => res.sendFile(path.join(__dirname, '../public/privacy.html')));
app.use('/api', routes);
app.use('/whatsapp', whatsappRoutes);

// معالج أخطاء JSON (400) وحجم الطلب الكبير (413) — يجب أن يكون قبل errorHandler
app.use((err, req, res, next) => {
  // JSON مشوه: يرمي SyntaxError من body-parser
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({ success: false, message: 'تنسيق JSON غير صالح في جسم الطلب' });
  }
  // حجم الطلب أكبر من الحد المسموح (2mb)
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ success: false, message: 'حجم الطلب أكبر من الحد المسموح به (2 ميجابايت)' });
  }
  next(err);
});

app.use(errorHandler);

// حالة الصحة — يُكشف عنها بعد تشغيل startupChecks في index.js
let _migrationsStatus = 'pending';
let _missingColumns = [];
export function setMigrationsStatus(status, missingColumns = []) {
  _migrationsStatus = status;
  _missingColumns = missingColumns;
}

app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok', migrations: _migrationsStatus, missingColumns: _missingColumns });
});

export default app;
