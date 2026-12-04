# Staff roles and portals

Three staff portals, one backend, one rule for who sees what.

| Portal | URL | Who | What they do |
|---|---|---|---|
| **Super Admin** | `#/super` | the system owner (`super_admin`) | creates Directorates, creates and resets staff accounts, issues partner API keys, reads the audit trail |
| **Admin** | `#/admin` | ESSI head office (`admin`, `officer`; a super admin may also open it) | works with the data of **every** Directorate: registrations, establishments, workers, change requests, audits, partner access |
| **Directorate** | `#/directorate` | a Directorate's staff (`directorate`) | the same work, but only for the establishments of **their own** Directorate |

One sign-in form serves all three. After signing in, a person who opens the wrong portal is sent to their own.

## The one rule: data scope

Everything a Directorate user may see is decided in **one place**: [`backend/app/services/scope.py`](../backend/app/services/scope.py).

```
sign in  ->  AdminUser.role (+ directorate_code)  ->  Scope  ->  every admin endpoint passes the Scope to its service
```

- `Scope(directorate_code=None)` = everything (head office, super admin).
- `Scope('100')` = only establishments whose `directorate_code` is `100`.
- Anything outside the scope behaves as if it did not exist (**404**), so ids cannot be probed.
- A Directorate account with no Directorate **fails closed**: it cannot sign in, and `scope_of` refuses it (never "everything").
- Partner keys, eligibility lookups and the global audit trail are head-office only (**403** for a Directorate account).

To add a new admin screen that touches establishments: take `scope: CurrentScope` in the endpoint, pass it to the service, and start the query with `scope.employers(select(...))` or look the record up through `scope.require(employer)`. Add a case to `backend/tests/test_roles.py`.

## Backend map

| File | What it is |
|---|---|
| `app/core/roles.py` | the four roles and which are head office |
| `app/services/scope.py` | `Scope`, `scope_of(admin)` |
| `app/api/deps.py` | `CurrentAdmin` (any staff), `CurrentScope`, `HeadOffice`, `SuperAdmin`, `require_roles(...)` |
| `app/api/v1/endpoints/admin.py` | operations API used by the Admin **and** Directorate portals (scoped) |
| `app/api/v1/endpoints/super_admin.py` | `/super/*`: overview, Directorates, staff (super admin only) |
| `app/services/directorates.py`, `staff.py`, `super_overview.py` | the rules behind `/super/*` |
| `app/schemas/super_admin.py` | request and response shapes of `/super/*` |
| `alembic/versions/0018_staff_roles.py` | `admin_users.directorate_code`, `admin_users.must_change_password` |

### Accounts and passwords
- The **first super admin** comes from `backend/.env`: set `SUPER_ADMIN_USERNAME` / `SUPER_ADMIN_PASSWORD` (and optionally `SUPER_ADMIN_NAME`, `SUPER_ADMIN_EMAIL`). When the API starts and no super admin exists, it creates the account. The person must choose their own password at the first sign-in; then **remove `SUPER_ADMIN_PASSWORD` from `.env`**.
- Lost the super admin password and have no e-mail on the account? Run `python -m app.create_admin --username <name> --role super_admin` on the server: it sets a new password.
- The super admin creates every other account in **Staff accounts** (name, username, **e-mail**, role, Directorate). The system generates a **temporary password, shown once**; the person must choose their own at the first sign-in (`must_change_password`). Until they do, every call except `profile` and `change-password` returns 403.
- **Reset password** (super admin) gives a new temporary password the same way and signs the person out everywhere. Super admin accounts cannot be changed through the API.
- A Directorate can be made **inactive**: its staff can no longer sign in and no new registration is assigned to it. Directorates are never deleted (their code is part of every EIN).

### What staff can do for themselves (no one else needed)
| Situation | What to do |
|---|---|
| Forgot the password | Sign-in page → **Forgot password?** → a 6-digit code goes to the e-mail / mobile on the account → choose a new password |
| Want a new password | **My account** → Change password (other sessions are signed out) |
| Changed e-mail or number | **My account** → Contact details (asks for the current password) |
| Locked after wrong passwords | Wait a minute, or the super admin presses **Unlock** |
| No e-mail on the account / code does not arrive | The super admin presses **Reset password** |

### Protections built in
- **Sign-in lock**: 5 wrong passwords lock the account for a short time (`MAX_LOGIN_ATTEMPTS`, `LOGIN_LOCK_SECONDS`). Wrong reset codes count too, and a lock cancels any outstanding code.
- **Same answer for any username** on "Forgot password": nobody can discover which usernames exist.
- **A changed or reset password signs the account out everywhere else** (`password_changed_at` is checked on every call); deactivating an account or a Directorate takes effect on the next call.
- **Everything is in the audit trail**: sign-ins, password changes and resets, account creation, Directorate changes.
- The temporary password is shown **once** and never stored in readable form.

### Known limits and when to revisit them
- Reset codes and the demo outbox: real SMS / e-mail delivery needs the gateway settings in `.env` (`SMS_*`, `SMTP_*`); until then codes are only visible in the demo inbox.
- No two-step verification yet. For the super admin, consider adding it before going fully live.
- Sessions last `ACCESS_TOKEN_MINUTES` (60) with no silent refresh: people sign in again after an hour.
- If one person works for two Directorates, create two accounts (one account = one Directorate).
- Migrations: after applying one, check the columns exist (`python -m alembic current` only shows the version number).

## Frontend map

```
features/
  portal/                shared by all three portals
    roles.ts             role -> portal and route (mirror of the backend roles)
    PortalGate.tsx       sign-in -> change password -> wrong-portal redirect -> the portal
    PortalShell.tsx      sidebar + top bar layout
    ChangePasswordCard.tsx
  admin/                 operations screens (Admin + Directorate portals)
    pages/AdminPage.tsx           head-office portal (thin wrapper)
    pages/DirectoratePage.tsx     Directorate portal (thin wrapper)
    pages/OperationsWorkspace.tsx menu + sections, shared by both
    views/ components/ adminApi.ts adminSlice.ts
  superadmin/            Super Admin portal
    pages/SuperAdminPage.tsx
    views/               OverviewView, DirectoratesView, StaffView, AuditTrailView
    components/          DirectorateFormModal, StaffFormModal, TemporaryPasswordNotice
    superAdminApi.ts
```

Reading order for a new developer: `portal/roles.ts` → `portal/PortalGate.tsx` → a page in `pages/` → its views.

## Adding a new section to a portal
1. Add the API call to the feature's `*Api.ts` (backend endpoint takes `CurrentScope` if it shows establishment data).
2. Add a view in `views/`.
3. Add one entry to `SECTIONS` in `OperationsWorkspace.tsx` (or `NAV` in `SuperAdminPage.tsx`); use `portals: ['admin']` to hide it from Directorate staff.
4. Add the rule to the server first: the menu only hides, the server decides.
