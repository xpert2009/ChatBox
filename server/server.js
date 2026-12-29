import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import * as Sentry from '@sentry/node';
import { connectDatabase } from './config/db.js';
import { assignMissingUsernames } from './scripts/assignUsernames.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import messageRoutes from './routes/messages.js';
import groupRoutes from './routes/groups.js';
import statusRoutes from './routes/status.js';
import uploadRoutes from './routes/upload.js';
import notificationRoutes from './routes/notifications.js';
import callRoutes from './routes/calls.js';
import { createHealthHandler, createReadinessHandler } from './routes/health.js';
import { attachSocketServer } from './socket/index.js';
import { UPLOAD_MAX_FILE_SIZE_MB } from './utils/uploadLimits.js';

if (process.env.SENTRY_DSN) {
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.NODE_ENV || 'development',
    sendDefaultPii: false,
  });
}

function getAllowedOrigins() {
  const allowedOrigin = process.env.CLIENT_URL || 'http://localhost:5173';
  return process.env.NODE_ENV === 'production'
    ? [...new Set([allowedOrigin, 'https://chatbox-frontend-xpert2009.vercel.app', 'https://localhost', 'capacitor://localhost'].filter(Boolean))]
    : [...new Set([allowedOrigin, 'http://localhost:5173', 'http://localhost:4173', 'https://localhost', 'capacitor://localhost'])];
}

export function createApp({
  uploadRouter = uploadRoutes,
  getUptime,
  getReadyState,
} = {}) {
  const app = express();
  app.set('trust proxy', 1);
  const allowedOrigins = getAllowedOrigins();

  app.use(helmet());
  app.use(compression({
    threshold: 1024,
    filter(req, res) {
      if (req.headers['x-no-compression']) return false;
      return compression.filter(req, res);
    },
  }));
  app.use((_req, res, next) => {
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });
  app.use(cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
      return callback(new Error('Origin is not allowed by CORS.'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-auth-token'],
  }));
  app.use(express.json({ limit: '1mb' }));
  const loginLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 5,
    message: { error: 'Too many login attempts. Wait 1 minute.' },
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => req.body?.email
      ? `email:${String(req.body.email).slice(0, 254).toLowerCase()}`
      : `ip:${ipKeyGenerator(req.ip)}`,
  });
  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 100,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many requests. Please try again in a minute.' },
    keyGenerator: (req) => req.user?.id
      ? `user:${req.user.id}`
      : req.get('authorization')
        ? `session:${createHash('sha256').update(req.get('authorization')).digest('hex').slice(0, 32)}`
        : `ip:${ipKeyGenerator(req.ip)}`,
  });
  app.get('/version', (_req, res) => res.json({ version: '1.1.0' }));
  app.get('/api/health', createHealthHandler(getUptime));
  app.get('/api/ready', createReadinessHandler(getReadyState));
  app.use('/api', apiLimiter);
  app.use('/api/auth/google', loginLimiter);
  app.use('/api/auth', authRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/messages', messageRoutes);
  app.use('/api/groups', groupRoutes);
  app.use('/api/status', statusRoutes);
  app.use('/api/upload', uploadRouter);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/calls', callRoutes);

  app.use((req, res) => res.status(404).json({ error: `Route not found: ${req.method} ${req.path}` }));
  if (process.env.SENTRY_DSN) Sentry.setupExpressErrorHandler(app);
  app.use((error, _req, res, _next) => {
    if (error.name === 'ValidationError') {
      return res.status(400).json({ error: 'The submitted data is invalid.' });
    }
    if (error.code === 11000) return res.status(409).json({ error: 'That value is already in use.' });
    if (error.name === 'MulterError' && error.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: `Files must be ${UPLOAD_MAX_FILE_SIZE_MB} MB or smaller.` });
    }
    console.error(error);
    res.status(error.status || 500).json({ error: error.status ? error.message : 'An unexpected server error occurred.' });
  });

  return app;
}

export async function startServer() {
  const requiredEnvVars = [
    'MONGODB_URI',
    'JWT_SECRET',
    'FIREBASE_PROJECT_ID',
    'CLOUDINARY_CLOUD_NAME',
  ];
  for (const varName of requiredEnvVars) {
    if (!process.env[varName]) {
      console.error(`Missing: ${varName} in .env file`);
      console.error('Check CREDENTIALS_GUIDE.md for setup help.');
    }
  }
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error('JWT_SECRET must be set to at least 32 characters.');
  }

  const app = createApp();
  const httpServer = http.createServer(app);
  const io = attachSocketServer(httpServer, getAllowedOrigins());
  app.set('io', io);

  const port = Number(process.env.PORT) || 5000;
  try {
    await connectDatabase();
    httpServer.listen(port, () => console.log(`Dream Chat API listening on ${port}`));
    void assignMissingUsernames().catch((error) => {
      console.error('Username migration failed:', error);
    });
  } catch (error) {
    console.error('Server startup failed:', error);
    process.exitCode = 1;
  }
  return httpServer;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await startServer();
}
