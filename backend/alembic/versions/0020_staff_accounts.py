"""staff accounts: e-mail and mobile for "forgot password", sign-in lock, last sign-in, password-change time

Adds only what is missing, so it is safe on any database.

Revision ID: 0020
Revises: 0019
Create Date: 2026-12-05 10:00:00
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0020'
down_revision: str | None = '0019'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

COLUMNS = {
    'email': sa.Column('email', sa.String(length=160), nullable=True),
    'mobile': sa.Column('mobile', sa.String(length=20), nullable=True),
    'failed_logins': sa.Column('failed_logins', sa.Integer(), nullable=False, server_default='0'),
    'locked_until': sa.Column('locked_until', sa.DateTime(timezone=True), nullable=True),
    'last_login_at': sa.Column('last_login_at', sa.DateTime(timezone=True), nullable=True),
    'password_changed_at': sa.Column('password_changed_at', sa.DateTime(timezone=True), nullable=True),
}


def upgrade() -> None:
    have = {c['name'] for c in sa.inspect(op.get_bind()).get_columns('admin_users')}
    with op.batch_alter_table('admin_users') as batch:
        for name, column in COLUMNS.items():
            if name not in have:
                batch.add_column(column.copy())
    uniques = {u['name'] for u in sa.inspect(op.get_bind()).get_unique_constraints('admin_users')}
    if 'uq_admin_users_email' not in uniques:
        with op.batch_alter_table('admin_users') as batch:
            batch.create_unique_constraint('uq_admin_users_email', ['email'])


def downgrade() -> None:
    with op.batch_alter_table('admin_users') as batch:
        batch.drop_constraint('uq_admin_users_email', type_='unique')
        for name in COLUMNS:
            batch.drop_column(name)
