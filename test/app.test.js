process.env.NODE_ENV = 'test'; process.env.JWT_SECRET = 'test-secret'; process.env.DB_FILE = ':memory:';
process.env.OFFER_DIR = require('path').join(require('os').tmpdir(), 'th-offers-' + process.pid);
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const bcrypt = require('bcryptjs');
const repo = require('../src/repositories');
const app = require('../src/app');
const { checkEligibility } = require('../src/services/placementService');
let server, base;
const call = async (m, p, body, cookie) => {
  const r = await fetch(base + p, { method: m, headers: { 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }) }, body: body && JSON.stringify(body) });
  const text = await r.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: r.status, data, headers: r.headers };
};
const reg = (o) => call('POST', '/api/auth/register', { password: 'Pass@1234', ...o });
const login = async (email) => (await call('POST', '/api/auth/login', { email, password: 'Pass@1234' })).headers.get('set-cookie').split(';')[0];
let hr, hr2, rahul, low, coord, jobId, appId;
before(async () => {
  server = app.listen(0); base = `http://localhost:${server.address().port}`;
  repo.users.insert({ name: 'Coord', email: 'c@x.edu', role: 'coordinator', passwordHash: bcrypt.hashSync('Pass@1234', 4) });
  await reg({ name: 'ABC', email: 'hr@abc.com', role: 'company' }); await reg({ name: 'Other Co', email: 'hr@other.com', role: 'company' });
  await reg({ name: 'Rahul', email: 'rahul@x.edu', role: 'student', branch: 'cse', cgpa: 8.2, backlogs: 1 });
  await reg({ name: 'Low', email: 'low@x.edu', role: 'student', branch: 'cse', cgpa: 5, backlogs: 0 });
  [hr, hr2, rahul, low, coord] = await Promise.all(['hr@abc.com', 'hr@other.com', 'rahul@x.edu', 'low@x.edu', 'c@x.edu'].map(login));
});
after(() => server.close());

test('eligibility rules: normal, boundary, failing', () => {
  const job = { minCgpa: 7, maxBacklogs: 2, branches: [] };
  assert.equal(checkEligibility({ cgpa: 8.2, backlogs: 1, branch: 'CSE' }, job).eligible, true);
  assert.equal(checkEligibility({ cgpa: 7, backlogs: 2, branch: 'CSE' }, job).eligible, true);
  assert.equal(checkEligibility({ cgpa: 6.99, backlogs: 0, branch: 'CSE' }, job).eligible, false);
  assert.equal(checkEligibility({ cgpa: 9, backlogs: 3, branch: 'CSE' }, job).eligible, false);
  assert.equal(checkEligibility({ cgpa: 9, backlogs: 0, branch: 'ECE' }, { ...job, branches: ['CSE'] }).eligible, false);
});
test('REGRESSION: full placement flow works end to end', async () => {
  const j = await call('POST', '/api/jobs', { title: 'Dev', minCgpa: 7, maxBacklogs: 2 }, hr); assert.equal(j.status, 201); jobId = j.data.id;
  assert.equal((await call('GET', '/api/jobs/eligible', null, rahul)).data.length, 1);
  assert.equal((await call('GET', '/api/jobs/eligible', null, low)).data.length, 0);
  assert.equal((await call('POST', `/api/jobs/${jobId}/apply`, null, low)).status, 403);
  const a = await call('POST', `/api/jobs/${jobId}/apply`, null, rahul); assert.equal(a.status, 201); appId = a.data.id;
  assert.equal((await call('POST', `/api/jobs/${jobId}/apply`, null, rahul)).status, 409);
  assert.equal((await call('POST', `/api/applications/${appId}/offer`, {}, hr)).status, 409);   // cannot skip steps
  for (const [act, body] of [['shortlist', {}], ['schedule', { date: '2026-12-20T10:00:00Z' }], ['result', { result: 'SELECTED' }], ['offer', {}]])
    assert.equal((await call('POST', `/api/applications/${appId}/${act}`, body, hr)).status, 200);
  assert.equal((await call('POST', `/api/applications/${appId}/respond`, { accept: true }, rahul)).data.status, 'ACCEPTED');
  const st = (await call('GET', '/api/reports/stats', null, coord)).data;
  assert.equal(st.studentsPlaced, 1); assert.equal(st.placementPercentage, 50);
});
test('V1(a) RBAC: wrong roles are rejected', async () => {
  assert.equal((await call('GET', '/api/jobs')).status, 401);
  assert.equal((await call('POST', '/api/jobs', { title: 'x', minCgpa: 7, maxBacklogs: 2 }, rahul)).status, 403);
  assert.equal((await call('GET', '/api/reports/stats', null, hr)).status, 403);
  assert.equal((await call('GET', '/api/students', null, rahul)).status, 403);
  assert.equal((await call('POST', `/api/jobs/${jobId}/apply`, null, hr)).status, 403);
  assert.equal((await reg({ name: 'A', email: 'a@x.edu', role: 'coordinator' })).status, 400);
});
test('V1(b) object-level authorization (IDOR): users cannot touch others\' objects', async () => {
  assert.equal((await call('GET', `/api/jobs/${jobId}/applications`, null, hr2)).status, 404);
  assert.equal((await call('POST', `/api/applications/${appId}/reject`, {}, hr2)).status, 404);
  assert.equal((await call('POST', `/api/applications/${appId}/respond`, { accept: false }, low)).status, 404);
  assert.equal((await call('GET', `/api/applications/${appId}/offer-letter`, null, low)).status, 404);
  assert.equal((await call('GET', `/api/applications/${appId}/offer-letter`, null, hr2)).status, 404);
  const own = await call('GET', `/api/jobs/${jobId}/eligibility`, null, low);    // eligibility always for the logged-in student
  assert.equal(own.data.eligible, false);
});
test('V3 sensitive data exposure: no emails / hashes / file names in responses', async () => {
  const bodies = JSON.stringify([(await call('GET', '/api/students', null, coord)).data, (await call('GET', `/api/jobs/${jobId}/applications`, null, hr)).data,
    (await call('GET', '/api/applications/mine', null, rahul)).data, (await call('GET', '/api/me', null, rahul)).data]);
  assert.ok(!/passwordHash|\$2[aby]\$|offerFile|\.txt/.test(bodies));
  assert.ok(!(await call('GET', '/api/students', null, coord)).data.some((s) => 'email' in s));
});
test('V4 predictable identifiers: UUIDs + owner can download offer letter', async () => {
  assert.match(appId, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  const dl = await call('GET', `/api/applications/${appId}/offer-letter`, null, rahul);
  assert.equal(dl.status, 200); assert.match(dl.data, /OFFER LETTER/);
});
test('V5 SQL injection: payloads are treated as data', async () => {
  for (const p of ["' OR '1'='1", "CSE'; DROP TABLE users;--", "x' UNION SELECT passwordHash,1,1,1,1 FROM users--"]) {
    const r = await call('GET', '/api/students?branch=' + encodeURIComponent(p), null, coord);
    assert.ok([200, 400].includes(r.status)); if (r.status === 200) assert.deepEqual(r.data, []);  // rejected by validation or treated as plain data
  }
  assert.equal((await call('GET', '/api/students?branch=CSE', null, coord)).data.length, 2);   // table intact
  const l = await call('POST', '/api/auth/login', { email: "' OR 1=1--", password: 'x' }); assert.equal(l.status, 401);
});
test('Other: cookie flags, auth errors, validation', async () => {
  const c = (await call('POST', '/api/auth/login', { email: 'rahul@x.edu', password: 'Pass@1234' })).headers.get('set-cookie');
  assert.match(c, /HttpOnly/); assert.match(c, /SameSite=Strict/);
  const a = await call('POST', '/api/auth/login', { email: 'rahul@x.edu', password: 'wrong' }), b = await call('POST', '/api/auth/login', { email: 'nobody@x.edu', password: 'wrong' });
  assert.deepEqual(a.data, b.data);                                                  // no user enumeration
  assert.equal((await call('GET', '/api/me', null, 'token=garbage')).status, 401);
  assert.equal((await reg({ name: 'Bad', email: 'bad', role: 'student' })).status, 400);
  assert.equal((await call('POST', '/api/jobs', { title: 'x', minCgpa: 99, maxBacklogs: 1 }, hr)).status, 400);
  assert.equal((await call('GET', '/api/applications/__proto__/offer-letter', null, rahul)).status, 404);
});

test('SECURITY: logged-out token must be rejected', async () => {
  const session = await login('rahul@x.edu');
  assert.equal((await call('GET', '/api/me', null, session)).status, 200);
  assert.equal((await call('POST', '/api/auth/logout', null, session)).status, 200);
  assert.equal((await call('GET', '/api/me', null, session)).status, 401);
});

test('SECURITY: cross-origin mutation must be rejected', async () => {
  const response = await fetch(base + '/api/jobs', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Cookie': hr,
      'Origin': 'https://untrusted.example'
    },
    body: JSON.stringify({
      title: 'Security Test Job',
      minCgpa: 7,
      maxBacklogs: 2
    })
  });
  assert.equal(response.status, 403);
});
