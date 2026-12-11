# TalentHub – Security Review Pack (Lab 7)

## A1. Run the tools (from the project folder)
```bash
npm install
semgrep scan --config auto .      # needs: pip install semgrep  (requires internet for rules)
npm audit
npx license-checker --summary
npm test                           # security tests below
```
Results observed when this package was prepared: `npm audit` → **0 vulnerabilities**; `license-checker` → MIT 105, ISC 7, BSD-3-Clause 3, Apache-2.0 3, others dual-licensed permissive (MIT/WTFPL, BSD/MIT/Apache). Semgrep was **not** run at preparation time – run it yourself and record the real output. Re-run everything and record your own results.

## A2/A3. Where each Lab 7 category is handled (code location → test that proves it, in `test/app.test.js`)
| Category | Control in this app | Code location | Test |
|---|---|---|---|
| V1(a) RBAC | `only(role)` middleware on every route; coordinator cannot self-register | `src/routers/index.js`, `authService.register` | "V1(a) RBAC" |
| V1(b) Object-level auth / IDOR | Student ID taken from session (`req.user`), never from URL; company ownership check; offer/response ownership checks; 404 instead of 403 | `placementService.ownedJob`, `respondToOffer`, `eligibility` | "V1(b) IDOR" |
| V3 Sensitive data exposure | Explicit column lists / DTOs: no email, password hash, file names; `Cache-Control: no-store` | `repositories` queries, `publicUser` | "V3" |
| V4 Predictable identifiers | UUID v4 record IDs; 128-bit random offer-letter filenames; download authorized per request | `repositories` `id()`, `transition('offer')`, `offerLetterPath` | "V4" |
| V5 SQL injection | All SQL parameterized (better-sqlite3 `?`/`@name`); UPDATE column names from a whitelist | `src/repositories/index.js` | "V5" |
| Other | bcrypt hashing, JWT (HS256 pinned, 1 h) in HttpOnly+SameSite=Strict cookie, rate limiting, helmet/CSP, body size limit, input validation, no stack traces, no user enumeration, UI uses `textContent` (no XSS) | `app.js`, `authService.js`, `public/app.js` | "Other" |

### Part A validation record (fill in with your own evidence)
| Category | Finding and code location | Severity | Validation evidence |
|---|---|---|---|
| V1(a) RBAC | | | |
| V1(b) Object-level authorization | | | |
| V3 Sensitive data exposure | | | |
| V4 Predictable identifiers | | | |
| V5 SQL injection | | | |
| Other | | | |

> This build is already hardened. If your tools/review confirm fewer than two vulnerabilities, the lab says to **consult faculty rather than invent findings**.

## C4. Privacy, licensing, accountability (starting points)
- **Privacy (DPDPA 2023):** the app stores names, emails, CGPA and backlog counts – personal data needing a stated purpose, consent at registration, retention limits, and a deletion/correction process (not implemented – note as a corrective action). Responses already minimise data.
- **Licensing:** all dependencies are permissive (see counts above); keep licence notices when distributing; verify any reused code separately.
- **Accountability:** record that you reviewed and ran every AI-generated change yourself.

## C5. REV record
| Vulnerability and code location | Severity | Correction | Verification result |
|---|---|---|---|
| Vulnerability 1 | | | |
| Vulnerability 2 | | | |

| Review item | Result / Evidence |
|---|---|
| Remaining security concerns | JSON-less SQLite single-node DB; no HTTPS in dev; no password reset/MFA; no audit log |
| Regression testing | `npm test` → PASS (8/8) |
| Final decision | APPROVED / NEEDS CORRECTION (your decision) |
| Reviewer / Date | |
