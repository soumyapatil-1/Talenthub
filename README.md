TalentHub – Campus Placement Management System (Node.js)
1. Application concept
TalentHub is one online platform that runs the whole campus placement process:

Student details → Eligibility check → Apply → Company shortlisting → Interview → Result → Offer → Accept → Placement report

User	What they can do
Student	See eligible jobs, apply, track application status, accept/decline an offer
Company	Post jobs with criteria, shortlist, schedule interviews, record results, issue offers
Placement Coordinator	View placement statistics (students placed, % placed, applications by status)
Example: ABC Technologies posts a job (min CGPA 7.0, max 2 backlogs). Rahul (CGPA 8.2, 1 backlog) is eligible and applies. Priya (CGPA 6.5) is blocked automatically. The company shortlists Rahul, interviews him, issues an offer, Rahul accepts, and the coordinator's report shows 1 student placed.

Application status flow: APPLIED → SHORTLISTED → INTERVIEW_SCHEDULED → SELECTED → OFFERED → ACCEPTED (or REJECTED / DECLINED). Steps cannot be skipped.

2. Architecture (layered)
Router layer      src/routers/        receives HTTP requests, checks login + role
Service layer     src/services/       business rules: eligibility, workflow, offers, statistics
Repository layer  src/repositories/   only place that touches the database (parameterized SQL)
Database          data/talenthub.db   SQLite: users, jobs, applications (created automatically)
Front-end         public/             login/register page + student, company, coordinator dashboards
Example – student applies: router receives request → service checks the job exists, no duplicate, eligibility rules → repository saves the application.

3. Commands to run (show these to sir)
Requires Node.js 18+ (check with node --version).

cd talenthub
npm install        # installs dependencies (incl. SQLite driver)
npm test           # 8 automated tests: functionality + security (RBAC, IDOR, SQL injection, data exposure...)
npm run seed       # creates the SQLite database with demo users
npm start          # open http://localhost:3000 in the browser (login page)
Demo logins (password Pass@1234): rahul@college.edu (student), priya@college.edu (student, ineligible), hr@abc.com (company), coordinator@college.edu (coordinator). You can also register new students/companies on the page.

Optional command-line walkthrough (second terminal, server running): npm run demo

Suggested live demo: login as hr@abc.com → post job (CGPA 7, backlogs 2) → logout → login as rahul@college.edu → Apply → logout → HR: Shortlist → Schedule → Selected → Issue offer → Rahul: Accept + download offer letter → login as coordinator → statistics + student search.

4. API endpoints
Authentication uses an HttpOnly cookie set at login (Bearer tokens also accepted).

Method & path	Role	Purpose
POST /api/auth/register · /login · /logout	public	Account + session
GET /api/me	any	Current user
GET /api/jobs · POST /api/jobs · GET /api/jobs/mine	any · company · company	List / create jobs
GET /api/jobs/eligible · GET /api/jobs/:id/eligibility	student	Eligibility for the logged-in student only
POST /api/jobs/:id/apply	student	Apply (eligibility enforced)
GET /api/applications/mine	student	My applications
GET /api/jobs/:id/applications	company (owner)	Applicants
POST /api/applications/:id/{shortlist,schedule,result,offer,reject}	company (owner)	Workflow steps
POST /api/applications/:id/respond	student (owner)	Accept / decline offer
GET /api/applications/:id/offer-letter	student/company/coordinator (owner)	Download offer letter
GET /api/students?branch=	coordinator	Student search (parameterized SQL)
GET /api/reports/stats	coordinator	Placement statistics
5. Security controls built in
See SECURITY_REVIEW.md for the mapping to Lab 7 (RBAC, IDOR, data exposure, predictable identifiers, SQL injection), tool commands and blank REV tables.

6. Upload to GitHub
git init && git add . && git commit -m "TalentHub placement management system"
git branch -M main
git remote add origin https://github.com/<your-username>/talenthub.git
git push -u origin main
(node_modules/ and data/ are excluded by .gitignore.)

7. Troubleshooting
npm install fails on better-sqlite3: use Node 20 or 22 LTS (prebuilt binaries); otherwise install Visual Studio Build Tools.
Port busy: PowerShell $env:PORT=4000; npm start
Reset everything: npm run seed
Production: set JWT_SECRET and NODE_ENV=production (enables Secure cookies; requires HTTPS).
