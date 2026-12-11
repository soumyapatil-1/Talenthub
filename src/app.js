const express = require('express');
const helmet = require('helmet');
const path = require('path');
const rateLimit = require('express-rate-limit');
const routes = require('./routers');

const app = express();
app.disable('x-powered-by');
app.use(helmet());                                   // CSP, X-Frame-Options, nosniff, etc.
app.use(express.json({ limit: '10kb' }));
app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, max: process.env.NODE_ENV === 'test' ? 10000 : 50 }));
app.use('/api', (q, s, n) => { s.set('Cache-Control', 'no-store'); n(); });
// Reject cross-origin state-changing API requests.
app.use('/api', (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return next();
  }

  const origin = req.get('Origin');
  const expectedOrigin = process.env.APP_ORIGIN ||
    `${req.protocol}://${req.get('host')}`;

  if (
    req.get('Sec-Fetch-Site') === 'cross-site' ||
    (origin && origin !== expectedOrigin)
  ) {
    return res.status(403).json({
      error: 'Cross-origin request rejected'
    });
  }

  next();
});

app.use('/api', routes);
app.use(express.static(path.join(__dirname, '../public')));
app.use((q, s) => s.status(404).json({ error: 'Not found' }));
app.use((err, q, s, n) => {                           // central error handler - never leaks stack traces
  if (err.status && err.status < 500) return s.status(err.status).json({ error: err.status === 400 && err.type ? 'Invalid request body' : err.message });
  console.error(err); s.status(500).json({ error: 'Internal server error' });
});
module.exports = app;

