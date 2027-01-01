import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import master from './routes/master.js';
import plan from './routes/plan.js';
import scan from './routes/scan.js';
import reports from './routes/reports.js';
import { adminRouter, authRouter } from './routes/users.js';
import { authenticate, need } from './auth.js';
import { runSqlMigrations } from './runMigrations.js';

const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));

app.use('/api/auth', authRouter);
app.use('/api', authenticate); // everything below needs a signed-in user
app.use('/api/admin', need('users'), adminRouter);
app.use('/api', master);
app.use('/api/plan', plan);
app.use('/api', scan);
app.use('/api', reports);

app.use((req, res) => res.status(404).json({ error: 'Not found' }));
app.use((err, req, res, next) => {
  if (err.status) return res.status(err.status).json({ error: err.message });
  if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Duplicate entry.' });
  console.error(err);
  res.status(500).json({ error: 'Server error.' });
});

await runSqlMigrations();
const port = Number(process.env.PORT || 3001);
app.listen(port, () => console.log(`API running on http://localhost:${port}`));
