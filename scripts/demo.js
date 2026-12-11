// Command-line walkthrough of the whole placement flow (server must be running: npm start).
const BASE = process.env.BASE || 'http://localhost:3000/api';
const call = async (method, path, body, cookie) => {
  const res = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }) }, body: body && JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => ({})), cookie: (res.headers.get('set-cookie') || '').split(';')[0] };
};
const login = async (email) => (await call('POST', '/auth/login', { email, password: 'Pass@1234' })).cookie;
const show = (t, r) => console.log(`\n=== ${t}\nHTTP ${r.status}\n${JSON.stringify(r.data, null, 2)}`);
(async () => {
  const [hr, rahul, priya, coord] = await Promise.all(['hr@abc.com', 'rahul@college.edu', 'priya@college.edu', 'coordinator@college.edu'].map(login));
  const job = await call('POST', '/jobs', { title: 'Software Developer', minCgpa: 7.0, maxBacklogs: 2, branches: ['CSE', 'ISE'] }, hr);
  show('1. ABC Technologies posts a job (min CGPA 7.0, max 2 backlogs)', job);
  show('2. Rahul (8.2, 1 backlog) sees eligible jobs', await call('GET', '/jobs/eligible', null, rahul));
  show('3. Priya (6.5) tries to apply -> blocked by eligibility rule', await call('POST', `/jobs/${job.data.id}/apply`, null, priya));
  const app = await call('POST', `/jobs/${job.data.id}/apply`, null, rahul); show('4. Rahul applies', app);
  const id = app.data.id;
  show('5. Company shortlists Rahul', await call('POST', `/applications/${id}/shortlist`, {}, hr));
  show('6. Company schedules interview', await call('POST', `/applications/${id}/schedule`, { date: '2026-12-20T10:00:00Z' }, hr));
  show('7. Interview result: SELECTED', await call('POST', `/applications/${id}/result`, { result: 'SELECTED' }, hr));
  show('8. Company issues offer', await call('POST', `/applications/${id}/offer`, {}, hr));
  show('9. Rahul accepts the offer', await call('POST', `/applications/${id}/respond`, { accept: true }, rahul));
  show('10. Coordinator views statistics', await call('GET', '/reports/stats', null, coord));
  show('11. SECURITY: student tries coordinator report -> 403', await call('GET', '/reports/stats', null, rahul));
  show('12. SECURITY: SQL-injection attempt in student search -> no data leaked', await call('GET', "/students?branch=' OR '1'='1", null, coord));
})();
