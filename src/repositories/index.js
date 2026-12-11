// Repository layer: the ONLY place that touches the SQLite database. Every query is parameterized.
const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const FILE = process.env.DB_FILE || path.join(__dirname, '../../data/talenthub.db');
if (FILE !== ':memory:') fs.mkdirSync(path.dirname(FILE), { recursive: true });
const db = new Database(FILE);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(`
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK(role IN('student','company','coordinator')), passwordHash TEXT NOT NULL,
  branch TEXT, cgpa REAL, backlogs INTEGER, createdAt TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, companyId TEXT NOT NULL REFERENCES users(id), companyName TEXT NOT NULL,
  title TEXT NOT NULL, description TEXT, minCgpa REAL NOT NULL, maxBacklogs INTEGER NOT NULL, branches TEXT NOT NULL, createdAt TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS applications(id TEXT PRIMARY KEY, jobId TEXT NOT NULL REFERENCES jobs(id), studentId TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL, interviewDate TEXT, interviewResult TEXT, offerFile TEXT, createdAt TEXT NOT NULL, UNIQUE(jobId, studentId));`);

const id = () => crypto.randomUUID();           // unpredictable identifiers (UUID v4)
const now = () => new Date().toISOString();
const job = (j) => j && { ...j, branches: JSON.parse(j.branches) };

const users = {
  insert(u) {
    const row = { id: id(), createdAt: now(), branch: null, cgpa: null, backlogs: null, ...u };
    db.prepare(`INSERT INTO users(id,name,email,role,passwordHash,branch,cgpa,backlogs,createdAt)
      VALUES(@id,@name,@email,@role,@passwordHash,@branch,@cgpa,@backlogs,@createdAt)`).run(row);
    return row;
  },
  byId: (i) => db.prepare('SELECT * FROM users WHERE id = ?').get(i),
  byEmail: (e) => db.prepare('SELECT * FROM users WHERE email = ?').get(e),
  countStudents: () => db.prepare("SELECT COUNT(*) n FROM users WHERE role='student'").get().n,
  // student search - branch is bound as a parameter, never concatenated into SQL
  searchStudents: (branch) => db.prepare(
    "SELECT id,name,branch,cgpa,backlogs FROM users WHERE role='student' AND (@b IS NULL OR branch=@b) ORDER BY name LIMIT 200").all({ b: branch }),
};
const jobs = {
  insert(j) {
    const row = { id: id(), createdAt: now(), ...j, branches: JSON.stringify(j.branches) };
    db.prepare(`INSERT INTO jobs(id,companyId,companyName,title,description,minCgpa,maxBacklogs,branches,createdAt)
      VALUES(@id,@companyId,@companyName,@title,@description,@minCgpa,@maxBacklogs,@branches,@createdAt)`).run(row);
    return job(row);
  },
  all: () => db.prepare('SELECT * FROM jobs ORDER BY createdAt DESC').all().map(job),
  byId: (i) => job(db.prepare('SELECT * FROM jobs WHERE id = ?').get(i)),
  byCompany: (c) => db.prepare('SELECT * FROM jobs WHERE companyId = ? ORDER BY createdAt DESC').all(c).map(job),
  count: () => db.prepare('SELECT COUNT(*) n FROM jobs').get().n,
};
const UPDATABLE = ['status', 'interviewDate', 'interviewResult', 'offerFile'];
const applications = {
  insert(a) {
    const row = { id: id(), createdAt: now(), interviewDate: null, interviewResult: null, offerFile: null, ...a };
    db.prepare(`INSERT INTO applications(id,jobId,studentId,status,interviewDate,interviewResult,offerFile,createdAt)
      VALUES(@id,@jobId,@studentId,@status,@interviewDate,@interviewResult,@offerFile,@createdAt)`).run(row);
    return row;
  },
  byId: (i) => db.prepare('SELECT * FROM applications WHERE id = ?').get(i),
  exists: (jobId, studentId) => !!db.prepare('SELECT 1 FROM applications WHERE jobId=? AND studentId=?').get(jobId, studentId),
  byStudent: (s) => db.prepare(`SELECT a.id,a.jobId,a.status,a.interviewDate,a.interviewResult,(a.offerFile IS NOT NULL) AS hasOffer,j.title,j.companyName
    FROM applications a JOIN jobs j ON j.id=a.jobId WHERE a.studentId=? ORDER BY a.createdAt DESC`).all(s),
  byJob: (j) => db.prepare(`SELECT a.id,a.jobId,a.status,a.interviewDate,a.interviewResult,u.name AS studentName,u.branch,u.cgpa
    FROM applications a JOIN users u ON u.id=a.studentId WHERE a.jobId=? ORDER BY a.createdAt`).all(j),
  hasAccepted: (s) => !!db.prepare("SELECT 1 FROM applications WHERE studentId=? AND status='ACCEPTED'").get(s),
  update(i, patch) {
    const k = Object.keys(patch).filter((c) => UPDATABLE.includes(c));   // column names come from a whitelist only
    db.prepare(`UPDATE applications SET ${k.map((c) => `${c}=@${c}`).join(',')} WHERE id=@id`).run({ ...Object.fromEntries(k.map((c) => [c, patch[c]])), id: i });
    return applications.byId(i);
  },
  count: () => db.prepare('SELECT COUNT(*) n FROM applications').get().n,
  byStatus: () => Object.fromEntries(db.prepare('SELECT status, COUNT(*) n FROM applications GROUP BY status').all().map((r) => [r.status, r.n])),
  placedStudents: () => db.prepare("SELECT COUNT(DISTINCT studentId) n FROM applications WHERE status='ACCEPTED'").get().n,
};
const reset = () => { db.exec('DELETE FROM applications; DELETE FROM jobs; DELETE FROM users;'); };
module.exports = { users, jobs, applications, reset };
