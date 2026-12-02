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
app.use(express.json());
app.use(
  '/fonts',
  express.static(path.join(__dirname, '../public/fonts'), {
    setHeaders: res => res.setHeader('Content-Type', 'application/x-protobuf'),
  }),
);
app.get('/privacy', (req, res) => res.sendFile(path.join(__dirname, '../public/privacy.html')));
app.use('/api', routes);
app.use('/whatsapp', whatsappRoutes);

app.use(errorHandler);

export default app;
