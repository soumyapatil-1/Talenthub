// Router layer: authentication (HttpOnly cookie or Bearer), role checks, delegates to services.
const { Router } = require('express');
const auth = require('../services/authService');
const svc = require('../services/placementService');
const { users } = require('../repositories');
const { HttpError } = require('../errors');

const cookieOpts = { httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', maxAge: 3600000 };
function tokenFrom(req) {
  const h = req.headers.authorization || '';
  if (h.startsWith('Bearer ')) return h.slice(7);
  const m = /(?:^|;\s*)token=([^;]+)/.exec(req.headers.cookie || '');
  return m ? m[1] : null;
}
function authenticate(req, res, next) {
  const t = tokenFrom(req);
  if (!t) throw new HttpError(401, 'login required');
  const user = users.byId(auth.verify(t).sub);
  if (!user) throw new HttpError(401, 'user no longer exists');
  req.user = user; next();
}
const only = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) throw new HttpError(403, `${roles.join('/')} access only`);
  next();
};
const r = Router();
r.post('/auth/register', (q, s) => s.status(201).json(auth.register(q.body)));
r.post('/auth/login', (q, s) => { const { token, user } = auth.login(q.body); s.cookie('token', token, cookieOpts).json({ user }); });
r.post('/auth/logout', (q, s) => {
  auth.revoke(tokenFrom(q));
  const { maxAge, ...clearOpts } = cookieOpts;
  s.clearCookie('token', clearOpts).json({ ok: true });
});

r.use(authenticate);
r.get('/me', (q, s) => s.json({ user: auth.publicUser(q.user) }));
r.get('/jobs', (q, s) => s.json(svc.listJobs()));
r.post('/jobs', only('company'), (q, s) => s.status(201).json(svc.createJob(q.user, q.body)));
r.get('/jobs/mine', only('company'), (q, s) => s.json(svc.myJobs(q.user)));
r.get('/jobs/eligible', only('student'), (q, s) => s.json(svc.eligibleJobs(q.user)));
r.get('/jobs/:id/eligibility', only('student'), (q, s) => s.json(svc.eligibility(q.user, q.params.id)));
r.post('/jobs/:id/apply', only('student'), (q, s) => s.status(201).json(svc.apply(q.user, q.params.id)));
r.get('/jobs/:id/applications', only('company'), (q, s) => s.json(svc.jobApplications(q.user, q.params.id)));
r.get('/applications/mine', only('student'), (q, s) => s.json(svc.myApplications(q.user)));
r.get('/applications/:id/offer-letter', (q, s) => s.download(svc.offerLetterPath(q.user, q.params.id), 'offer-letter.txt'));
r.post('/applications/:id/respond', only('student'), (q, s) => s.json(svc.respondToOffer(q.user, q.params.id, q.body.accept === true)));
r.post('/applications/:id/:action', only('company'), (q, s) => s.json(svc.transition(q.user, q.params.id, q.params.action, q.body)));
r.get('/students', only('coordinator'), (q, s) => s.json(svc.searchStudents(q.query.branch)));
r.get('/reports/stats', only('coordinator'), (q, s) => s.json(svc.stats()));
module.exports = r;

