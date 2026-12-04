"""Who can sign in to the staff portals, and what each role is for.

    super_admin   Owns the system: creates Directorates and their staff accounts, issues partner API keys, reads the audit trail.
                  Sees the data of every Directorate.
    admin         ESSI head office: works with the data of every Directorate (registrations, workers, audits ...).
    officer       Head-office officer: the same data as admin, but cannot issue partner keys.
    directorate   A Directorate's staff: sees and works only with the establishments (and their workers) of their own Directorate.

The data a role may see is decided in ONE place: app/services/scope.py. The pages a role may open are decided in ONE place on the
frontend: frontend/src/features/portal/roles.ts. Keep the two in step.
"""


class Role:
    SUPER_ADMIN = 'super_admin'
    ADMIN = 'admin'
    OFFICER = 'officer'
    DIRECTORATE = 'directorate'


ALL_ROLES = (Role.SUPER_ADMIN, Role.ADMIN, Role.OFFICER, Role.DIRECTORATE)
# roles that see every Directorate's data
HEAD_OFFICE_ROLES = (Role.SUPER_ADMIN, Role.ADMIN, Role.OFFICER)
# roles a super admin may give to the accounts they create (super admins are created only from the command line)
ASSIGNABLE_ROLES = (Role.DIRECTORATE, Role.ADMIN, Role.OFFICER)
