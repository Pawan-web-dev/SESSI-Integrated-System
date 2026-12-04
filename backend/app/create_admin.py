"""Create an ESSI administrator / officer account, or reset its password.

    python -m app.create_admin                       (asks for everything)
    python -m app.create_admin --username officer1 --name "Ayesha Khan" --role officer
    python -m app.create_admin --username boss --name "System Owner" --role super_admin   (an existing username is promoted / its password reset)

Directorate accounts are not created here: the super admin creates them in the Super Admin portal (Staff accounts).

The password is always typed in (hidden) – it is never passed on the command line.
Alternatively set ADMIN_USERNAME / ADMIN_PASSWORD in .env: the API creates that first admin when it starts.
"""
import argparse
import getpass
import sys

from sqlalchemy import select

from app.core.config import get_settings
from app.core.security import hash_password, password_problem
from app.db.session import SessionLocal
from app.models import AdminUser


def ensure_first_admin() -> str | None:
    """Create the first accounts named in .env. Runs at API start-up; returns a message for the log, or None when nothing was done.

    SUPER_ADMIN_* : the system owner, created when no super admin exists yet. Must choose their own password at the first sign-in.
    ADMIN_*       : a head-office admin, created only when there is no staff account at all (a brand-new database).
    """
    s = get_settings()
    messages: list[str] = []
    with SessionLocal() as db:
        if s.super_admin_password and not db.scalars(select(AdminUser.id).where(AdminUser.role == 'super_admin')).first():
            problem = password_problem(s.super_admin_password)
            username = s.super_admin_username.strip().lower()
            if problem:
                messages.append(f'SUPER_ADMIN_PASSWORD in .env is not used: {problem}')
            elif db.scalars(select(AdminUser.id).where(AdminUser.username == username)).first():
                messages.append(f'SUPER_ADMIN_USERNAME "{username}" is already used by another account. Choose a different one in .env.')
            else:
                db.add(AdminUser(username=username, full_name=s.super_admin_name, role='super_admin', active=True, email=s.super_admin_email.strip().lower() or None,
                                 password_hash=hash_password(s.super_admin_password), must_change_password=True))
                db.commit()
                messages.append(f'Created super admin "{username}" from .env. Sign in at #/super, choose your own password, then remove SUPER_ADMIN_PASSWORD from .env.')
        if s.admin_password and not db.scalars(select(AdminUser.id)).first():
            problem = password_problem(s.admin_password)
            if problem:
                messages.append(f'ADMIN_PASSWORD in .env is not used: {problem}')
            else:
                db.add(AdminUser(username=s.admin_username.strip().lower(), full_name=s.admin_name, role='admin', active=True,
                                 password_hash=hash_password(s.admin_password)))
                db.commit()
                messages.append(f'Created admin "{s.admin_username}" from .env. Change its password, then remove ADMIN_PASSWORD from .env.')
    return ' '.join(messages) or None


def main() -> None:
    parser = argparse.ArgumentParser(description='Create an ESSI administrator / officer account.')
    parser.add_argument('--username')
    parser.add_argument('--name', help='Full name')
    parser.add_argument('--role', choices=['super_admin', 'admin', 'officer'], default='admin')
    args = parser.parse_args()

    username = (args.username or input('Username: ')).strip().lower()
    if not username:
        sys.exit('Username is required.')

    with SessionLocal() as db:
        user = db.scalars(select(AdminUser).where(AdminUser.username == username)).first()
        if user:
            print(f'User "{username}" exists – setting a new password.')
        else:
            name = (args.name or input('Full name: ')).strip()
            if not name:
                sys.exit('Full name is required.')
            user = AdminUser(username=username, full_name=name, role=args.role, active=True)
            db.add(user)

        password = getpass.getpass('Password: ')
        problem = password_problem(password)
        if problem:
            sys.exit(problem)
        if getpass.getpass('Repeat password: ') != password:
            sys.exit('Passwords do not match.')
        user.password_hash = hash_password(password)
        db.commit()
        print(f'Saved {user.role} "{username}". Sign in at #/admin in the portal.')


if __name__ == '__main__':
    main()
