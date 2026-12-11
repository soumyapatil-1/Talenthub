// Service layer: all business rules (eligibility, workflow, offers, statistics).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { users, jobs, applications } = require('../repositories');
const { HttpError } = require('../errors');
const OFFER_DIR = process.env.OFFER_DIR || path.join(__dirname, '../../data/offers');

function checkEligibility(student, job) {
  const reasons = [];
  if (student.cgpa < job.minCgpa) reasons.push(`CGPA ${student.cgpa} is below required ${job.minCgpa}`);
  if (student.backlogs > job.maxBacklogs) reasons.push(`${student.backlogs} active backlogs exceeds allowed ${job.maxBacklogs}`);
  if (job.branches.length && !job.branches.includes(student.branch)) reasons.push(`branch ${student.branch} not allowed`);
  return { eligible: reasons.length === 0, reasons };
}
function createJob(company, b = {}) {
  if (typeof b.title !== 'string' || !b.title.trim() || b.title.length > 100) throw new HttpError(400, 'title required (max 100 chars)');
  if (typeof b.minCgpa !== 'number' || b.minCgpa < 0 || b.minCgpa > 10) throw new HttpError(400, 'minCgpa must be 0-10');
  if (!Number.isInteger(b.maxBacklogs) || b.maxBacklogs < 0 || b.maxBacklogs > 50) throw new HttpError(400, 'maxBacklogs must be an integer 0-50');
  const branches = Array.isArray(b.branches) ? b.branches.slice(0, 20).map((x) => String(x).trim().toUpperCase().slice(0, 20)).filter(Boolean) : [];
  return jobs.insert({ companyId: company.id, companyName: company.name, title: b.title.trim(),
    description: String(b.description || '').slice(0, 500), minCgpa: b.minCgpa, maxBacklogs: b.maxBacklogs, branches });
}
const listJobs = () => jobs.all();
const myJobs = (company) => jobs.byCompany(company.id);
const eligibleJobs = (student) => jobs.all().filter((j) => checkEligibility(student, j).eligible);
// Eligibility is always computed for the AUTHENTICATED student (no studentId taken from the URL -> no IDOR).
function eligibility(student, jobId) {
  const j = jobs.byId(jobId);
  if (!j) throw new HttpError(404, 'job not found');
  return checkEligibility(student, j);
}
function apply(student, jobId) {
  const j = jobs.byId(jobId);
  if (!j) throw new HttpError(404, 'job not found');
  if (applications.exists(jobId, student.id)) throw new HttpError(409, 'already applied');
  const res = checkEligibility(student, j);
  if (!res.eligible) throw new HttpError(403, 'not eligible: ' + res.reasons.join('; '));
  const a = applications.insert({ jobId, studentId: student.id, status: 'APPLIED' });
  return { id: a.id, jobId, status: a.status };
}
const myApplications = (student) => applications.byStudent(student.id);

function ownedJob(company, jobId) {
  const j = jobs.byId(jobId);
  if (!j || j.companyId !== company.id) throw new HttpError(404, 'job not found'); // 404 for both: no resource enumeration
  return j;
}
const jobApplications = (company, jobId) => { ownedJob(company, jobId); return applications.byJob(jobId); };

const FLOW = {
  shortlist: { from: ['APPLIED'], to: 'SHORTLISTED' },
  schedule: { from: ['SHORTLISTED'], to: 'INTERVIEW_SCHEDULED' },
  result: { from: ['INTERVIEW_SCHEDULED'] },
  offer: { from: ['SELECTED'], to: 'OFFERED' },
  reject: { from: ['APPLIED', 'SHORTLISTED', 'INTERVIEW_SCHEDULED'], to: 'REJECTED' },
};
function transition(company, appId, action, b = {}) {
  const rule = Object.hasOwn(FLOW, action) ? FLOW[action] : null;
  if (!rule) throw new HttpError(404, 'unknown action');
  const app = applications.byId(appId);
  if (!app) throw new HttpError(404, 'application not found');
  const j = ownedJob(company, app.jobId);
  if (!rule.from.includes(app.status)) throw new HttpError(409, `cannot ${action} when status is ${app.status}`);
  const patch = { status: rule.to };
  if (action === 'schedule') {
    if (typeof b.date !== 'string' || Number.isNaN(Date.parse(b.date))) throw new HttpError(400, 'valid date required');
    patch.interviewDate = b.date;
  }
  if (action === 'result') {
    if (!['SELECTED', 'REJECTED'].includes(b.result)) throw new HttpError(400, 'result must be SELECTED or REJECTED');
    patch.status = b.result; patch.interviewResult = b.result;
  }
  if (action === 'offer') { // unpredictable filename (128-bit random), access controlled by downloadOffer()
    const student = users.byId(app.studentId);
    fs.mkdirSync(OFFER_DIR, { recursive: true });
    patch.offerFile = crypto.randomBytes(16).toString('hex') + '.txt';
    fs.writeFileSync(path.join(OFFER_DIR, patch.offerFile),
      `OFFER LETTER\n\nDear ${student.name},\n\n${j.companyName} is pleased to offer you the position of ${j.title}.\nPlease accept or decline through TalentHub.\n\nIssued: ${new Date().toISOString()}\n`);
  }
  const u = applications.update(appId, patch);
  return { id: u.id, status: u.status, interviewDate: u.interviewDate };
}
function respondToOffer(student, appId, accept) {
  const app = applications.byId(appId);
  if (!app || app.studentId !== student.id) throw new HttpError(404, 'application not found');
  if (app.status !== 'OFFERED') throw new HttpError(409, 'no pending offer');
  if (accept && applications.hasAccepted(student.id)) throw new HttpError(409, 'you have already accepted another offer');
  const u = applications.update(appId, { status: accept ? 'ACCEPTED' : 'DECLINED' });
  return { id: u.id, status: u.status };
}
// Offer letter download: only the student it belongs to, the issuing company, or a coordinator.
function offerLetterPath(user, appId) {
  const app = applications.byId(appId);
  if (!app || !app.offerFile) throw new HttpError(404, 'not found');
  const j = jobs.byId(app.jobId);
  const allowed = user.role === 'coordinator' || (user.role === 'student' && app.studentId === user.id) || (user.role === 'company' && j.companyId === user.id);
  if (!allowed) throw new HttpError(404, 'not found');
  return path.join(OFFER_DIR, path.basename(app.offerFile));
}
function searchStudents(branch) {
  if (branch !== undefined && (typeof branch !== 'string' || branch.length > 20)) throw new HttpError(400, 'invalid branch');
  return users.searchStudents(branch ? branch.trim().toUpperCase() : null);
}
function stats() {
  const total = users.countStudents(), placed = applications.placedStudents();
  return { totalStudents: total, totalJobs: jobs.count(), totalApplications: applications.count(), byStatus: applications.byStatus(),
    studentsPlaced: placed, placementPercentage: total ? +((placed / total) * 100).toFixed(1) : 0 };
}
module.exports = { checkEligibility, createJob, listJobs, myJobs, eligibleJobs, eligibility, apply, myApplications, jobApplications, transition, respondToOffer, offerLetterPath, searchStudents, stats };
