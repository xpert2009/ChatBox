# Two-Account Access Test Report

- **Run time:** 2026-11-24 19:04:01 +05:30
- **Frontend:** `https://chatbox-frontend-xpert2009.vercel.app`
- **Backend:** `https://chatbox-pgpf.onrender.com`
- **Runner:** Playwright 1.65.1 / Chromium
- **Result:** 5 passed, 0 failed

## Checks

| Check | Result | Evidence |
|---|---|---|
| Context A opens the live frontend | PASS | HTTP 200 |
| Context B is a separate, incognito-like browser context | PASS | Confirmed distinct Playwright browser contexts |
| Context B requests `/api/messages/test-room-123` without a token | PASS | HTTP 401 Unauthorized |
| Context B requests `/api/notifications` without a token | PASS | HTTP 401 Unauthorized |
| Context B requests `/api/status` without a token | PASS | HTTP 401 Unauthorized |

## Notes

- Context A loaded the frontend; Context B made direct API requests from its isolated context. No Gmail accounts were signed in; both contexts were used without valid authentication credentials.
- The message endpoint was tested at the exact requested path. The endpoint rejected the unauthenticated request with HTTP 401.
- `npm audit` for the project test dependencies reported zero vulnerabilities.

## Reproduce

```powershell
npm run test:two-account
```
