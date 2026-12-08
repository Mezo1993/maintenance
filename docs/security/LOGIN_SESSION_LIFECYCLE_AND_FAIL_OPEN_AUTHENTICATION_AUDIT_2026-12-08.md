# Login, Session Lifecycle, and Fail-Open Authentication Audit — 2026-12-08

## Scope
Static inspection of `maintenance-site/app.js` on `main`. No login attempts, production API probes, database writes, or user/account changes were performed.

- Main app SHA: `092bdff3bd9cd229a1dbe3769eb4d5a783455cc0`
- File length: 314,781 characters
- Relevant code areas: data loading helpers around byte offset 192k; login component around 218k; root application component around 267k; logout control around 289k.

## Confirmed findings

### 1. Credentials and user records are loaded before authentication
The root component calls `Sl("users")` alongside the other 11 application collections during initial page startup, before a user is authenticated. The login component receives the full users array as a prop and compares the entered username and password directly against each row's `username` and `password`.

Consequences:
- The user directory and password fields are delivered to the unauthenticated browser.
- Authentication is a client-side comparison, not a server-verified identity.
- A user able to inspect browser-delivered data can inspect the loaded account records.
- The frontend login check does not establish an authenticated server session or issue a verifiable access token.

### 2. A hardcoded fallback administrator is created on failure or empty user data
After loading, the app uses the fetched users if the array is non-empty; otherwise it substitutes a local object with username `admin`, password `admin123`, display name for the system administrator, and role `أدمن`. The outer initialization catch also installs this same fallback object.

The login component then accepts credentials by finding a matching object in the supplied array. Therefore, if the users collection is empty or loading fails, the hardcoded credentials can satisfy the local login check. This is a confirmed fail-open authentication bypass in the shipped source, not merely a theoretical concern.

This audit did not attempt to use the credentials against production.

### 3. Load errors do not block the fallback login path
The per-collection loader retries three times and then returns an empty array while marking the key as failed. The outer initialization continues and installs the fallback account if the users array is empty. A warning is displayed for failed collection loads, but the login form remains available. The UI's save guard for failed collections does not turn this login path into a fail-closed authentication gate.

### 4. Logout clears only local React state
The visible logout button calls the React state setter with `null` for the current user. No logout API, server-side session revocation, token invalidation, or activity-log logout event is called in this path. Since no real authenticated session is established by the login flow, logout only hides the authenticated UI in the current page state.

### 5. No persistent session lifecycle was found
The inspected app bundle contains no use of `localStorage` or `sessionStorage` for an authenticated session. The current user is held in component state. Refreshing the page returns to the initialization/login flow; there is no server-backed session renewal, expiry, revocation, or role refresh mechanism in this client flow.

### 6. Role and site values are client-side account attributes
After local login, role level and site scope are derived from the selected user object in the browser. The current code uses these values to conditionally render tabs and filter records. This is not a substitute for server-side authorization. A client-side role/site value is not independently verified by the API.

## Risk classification
- **Critical confirmed defect:** hardcoded fallback credentials allow local login when user data is empty or unavailable.
- **Critical confirmed design weakness:** plaintext password values are loaded to unauthenticated browser clients.
- **Critical confirmed design weakness:** no server-verified authentication/session is established.
- **High confirmed weakness:** logout only clears local UI state.
- **High confirmed weakness:** role and site scope are client-side controls, not trusted authorization.
- **Not established:** evidence that a specific person used the fallback credentials, accessed data, or exploited the behavior.

## Safe remediation design — not implemented
1. Remove all local password comparison and fallback-account paths only as part of an approved, staged authentication transition.
2. Establish a server-verified identity and short-lived session/token flow; enforce authorization in the API and database, not in the UI alone.
3. Never send password hashes or plaintext passwords to the browser. Preserve existing account records while defining a secure credential migration/reset process.
4. Fail closed when authentication/user loading fails: show a service-unavailable/login error and do not create a local identity.
5. Implement actual logout/revocation and session expiry/refresh behavior.
6. Resolve role and site scope from trusted server-side records for each request; do not accept client-supplied role or site as authorization.
7. Plan account-by-account migration, including recovery for existing users, without silently changing roles or site assignments.
8. Test against a separate synthetic environment, not the current production-mirrored test project, unless explicit approval is given.

## Production safety
No user accounts, passwords, roles, permissions, database rows, RLS policies, or API code were changed. No deployment, merge, or production login test was performed. Any remediation requires explicit approval, verified recoverable backups, a migration and rollback plan, and a controlled user communication/recovery plan.

## Verification
The report is based on the current `main` source SHA listed above. It does not claim the currently deployed Netlify artifact is identical; deployed commit and environment settings remain to be verified.
