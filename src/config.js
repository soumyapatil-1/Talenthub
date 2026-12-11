const crypto = require('crypto');
// Set JWT_SECRET in the environment for production. Dev fallback is random per run.
if (!process.env.JWT_SECRET) console.warn('[warn] JWT_SECRET not set - using a temporary random secret.');
module.exports = {
  JWT_SECRET: process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex'),
  JWT_EXPIRES: '1h',
};
