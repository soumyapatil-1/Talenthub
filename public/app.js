// Front-end: all dynamic text is inserted with textContent (never innerHTML) -> no XSS from stored data.
const $ = (s) => document.querySelector(s);
const el = (t, p = {}, ...kids) => { const e = Object.assign(document.createElement(t), p); kids.flat().forEach((k) => e.append(k)); return e; };
async function api(method, path, body) {
  const r = await fetch('/api' + path, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body && JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Request failed');
  return d;
}
const msg = (t, ok) => { $('#msg').textContent = t || ''; $('#msg').className = ok ? 'ok' : 'err'; };
const btn = (label, fn) => el('button', { textContent: label, onclick: fn });
const table = (head, rows) => el('table', {}, el('tr', {}, head.map((h) => el('th', { textContent: h }))),
  rows.map((r) => el('tr', {}, r.map((c) => el('td', {}, c instanceof Node ? c : String(c ?? ''))))));
const act = async (fn, refresh, ok) => { try { await fn(); msg(ok || 'Done', true); } catch (e) { msg(e.message); } refresh && refresh(); };
let me = null;

async function boot() { try { me = (await api('GET', '/me')).user; } catch { me = null; } render(); }
function render() {
  $('#auth').hidden = !!me; $('#app').hidden = !me; $('#logout').hidden = !me; $('#who').textContent = me ? `${me.name} (${me.role})` : '';
  if (me) ({ student, company, coordinator }[me.role])();
}
async function student() {
  const [jobs, apps] = await Promise.all([api('GET', '/jobs/eligible'), api('GET', '/applications/mine')]);
  $('#main').replaceChildren(
    el('h2', { textContent: `Welcome ${me.name} — CGPA ${me.cgpa}, backlogs ${me.backlogs}` }), el('h3', { textContent: 'Jobs you are eligible for' }),
    table(['Company', 'Title', 'Min CGPA', 'Max backlogs', ''], jobs.map((j) => [j.companyName, j.title, j.minCgpa, j.maxBacklogs,
      btn('Apply', () => act(() => api('POST', `/jobs/${j.id}/apply`), student, 'Applied'))])),
    el('h3', { textContent: 'My applications' }),
    table(['Company', 'Title', 'Status', 'Interview', 'Actions'], apps.map((a) => [a.companyName, a.title, a.status, a.interviewDate || '-', el('span', {},
      a.status === 'OFFERED' ? [btn('Accept', () => act(() => api('POST', `/applications/${a.id}/respond`, { accept: true }), student, 'Offer accepted')),
        btn('Decline', () => act(() => api('POST', `/applications/${a.id}/respond`, { accept: false }), student))] : '',
      a.hasOffer ? el('a', { href: `/api/applications/${a.id}/offer-letter`, textContent: 'Offer letter' }) : '')])));
}
async function company() {
  const jobs = await api('GET', '/jobs/mine');
  const f = el('form', { onsubmit: (e) => { e.preventDefault(); const d = new FormData(f);
    act(() => api('POST', '/jobs', { title: d.get('title'), minCgpa: Number(d.get('minCgpa')), maxBacklogs: Number(d.get('maxBacklogs')),
      branches: d.get('branches').split(',').map((x) => x.trim()).filter(Boolean) }), company, 'Job posted'); } },
    el('div', { className: 'row' }, ...[['title', 'Job title', 'text'], ['minCgpa', 'Min CGPA', 'number'], ['maxBacklogs', 'Max backlogs', 'number'], ['branches', 'Branches (CSE,ISE; blank = all)', 'text']]
      .map(([n, l, t]) => el('label', { textContent: l }, el('input', { name: n, type: t, step: 'any', required: n !== 'branches' })))), el('button', { textContent: 'Post job' }));
  $('#main').replaceChildren(el('h2', { textContent: 'Post a job' }), f, el('h3', { textContent: 'My jobs' }),
    table(['Title', 'Min CGPA', 'Max backlogs', 'Branches', ''], jobs.map((j) => [j.title, j.minCgpa, j.maxBacklogs, j.branches.join(', ') || 'All', btn('Applicants', () => applicants(j))])), el('div', { id: 'apps' }));
}
async function applicants(j) {
  const list = await api('GET', `/jobs/${j.id}/applications`);
  const post = (a, action, body) => act(() => api('POST', `/applications/${a.id}/${action}`, body), () => applicants(j));
  const actions = (a) => ({
    APPLIED: [btn('Shortlist', () => post(a, 'shortlist')), btn('Reject', () => post(a, 'reject'))],
    SHORTLISTED: [btn('Schedule interview', () => { const d = prompt('Interview date/time (e.g. 2026-12-20T10:00)'); d && post(a, 'schedule', { date: d }); }), btn('Reject', () => post(a, 'reject'))],
    INTERVIEW_SCHEDULED: [btn('Selected', () => post(a, 'result', { result: 'SELECTED' })), btn('Not selected', () => post(a, 'result', { result: 'REJECTED' }))],
    SELECTED: [btn('Issue offer', () => post(a, 'offer'))], OFFERED: [el('a', { href: `/api/applications/${a.id}/offer-letter`, textContent: 'Offer letter' })],
  }[a.status] || []);
  $('#apps').replaceChildren(el('h3', { textContent: `Applicants for ${j.title}` }),
    table(['Student', 'Branch', 'CGPA', 'Status', 'Interview', 'Actions'], list.map((a) => [a.studentName, a.branch, a.cgpa, a.status, a.interviewDate || '-', el('span', {}, actions(a))])));
}
async function coordinator() {
  const s = await api('GET', '/reports/stats');
  const stat = (l, v) => el('div', { className: 'stat' }, el('b', { textContent: v }), l);
  const out = el('div'), f = el('form', { onsubmit: async (e) => { e.preventDefault(); try {
    const r = await api('GET', '/students?branch=' + encodeURIComponent(f.branch.value.trim()));
    out.replaceChildren(table(['Name', 'Branch', 'CGPA', 'Backlogs'], r.map((x) => [x.name, x.branch, x.cgpa, x.backlogs]))); msg(''); } catch (er) { msg(er.message); } } },
    el('label', { textContent: 'Search students by branch (blank = all)' }, el('input', { name: 'branch', maxLength: 20 })), el('button', { textContent: 'Search' }));
  $('#main').replaceChildren(el('h2', { textContent: 'Placement statistics' }),
    el('div', { className: 'stats' }, stat('Students', s.totalStudents), stat('Jobs', s.totalJobs), stat('Applications', s.totalApplications), stat('Placed', s.studentsPlaced), stat('% placed', s.placementPercentage + '%')),
    el('h3', { textContent: 'Applications by status' }), table(['Status', 'Count'], Object.entries(s.byStatus)), el('h3', { textContent: 'Student search' }), f, out);
}
$('#tabLogin').onclick = () => { $('#loginForm').hidden = false; $('#regForm').hidden = true; $('#tabLogin').className = 'on'; $('#tabReg').className = ''; };
$('#tabReg').onclick = () => { $('#loginForm').hidden = true; $('#regForm').hidden = false; $('#tabReg').className = 'on'; $('#tabLogin').className = ''; };
$('#regForm').role.onchange = (e) => { $('#studentFields').hidden = e.target.value !== 'student'; };
$('#loginForm').onsubmit = async (e) => { e.preventDefault(); const d = new FormData(e.target);
  try { await api('POST', '/auth/login', { email: d.get('email'), password: d.get('password') }); msg(''); e.target.reset(); boot(); } catch (er) { msg(er.message); } };
$('#regForm').onsubmit = async (e) => { e.preventDefault(); const d = new FormData(e.target), st = d.get('role') === 'student';
  const body = { role: d.get('role'), name: d.get('name'), email: d.get('email'), password: d.get('password') };
  if (st) Object.assign(body, { branch: d.get('branch'), cgpa: Number(d.get('cgpa')), backlogs: Number(d.get('backlogs')) });
  try { await api('POST', '/auth/register', body); msg('Account created - please login', true); e.target.reset(); $('#tabLogin').click(); } catch (er) { msg(er.message); } };
$('#logout').onclick = async () => { await api('POST', '/auth/logout'); me = null; render(); };
boot();
