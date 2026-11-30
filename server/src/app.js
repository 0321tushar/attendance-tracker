import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';

import { initSchema } from './db.js';
import { seedDatabase } from './seed.js';
import authRoutes from './routes/auth.js';
import attendanceRoutes from './routes/attendance.js';
import locationRoutes from './routes/locations.js';
import userRoutes from './routes/users.js';
import leaveRoutes from './routes/leaves.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Initialize schema and seed demo accounts
initSchema();
seedDatabase({ force: false });

const app = express();

app.use(
  cors({
    origin: true,
    credentials: true,
  })
);
app.use(express.json({ limit: '5mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'trackdesk-api', timestamp: new Date().toISOString() });
});

app.use('/api/auth', authRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/locations', locationRoutes);
app.use('/api/users', userRoutes);
app.use('/api/leaves', leaveRoutes);

// In production standalone mode, serve client dist if available
const clientDistPath = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(clientDistPath)) {
  app.use(express.static(clientDistPath));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(clientDistPath, 'index.html'));
  });
}

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Unexpected server error', details: err?.message || String(err) });
});

export default app;
