"""staff roles: a Directorate for directorate staff, and a flag that forces a new password after the super admin issued one

Revision ID: 0018
Revises: 0017
Create Date: 2026-12-04 12:00:00
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0018'
down_revision: str | None = '0017'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table('admin_users') as batch:
        batch.add_column(sa.Column('directorate_code', sa.String(length=3), nullable=True))
        batch.add_column(sa.Column('must_change_password', sa.Boolean(), nullable=False, server_default=sa.false()))
        batch.create_foreign_key('fk_admin_users_directorate_code_directorates', 'directorates', ['directorate_code'], ['code'])
        batch.create_index('ix_admin_users_directorate_code', ['directorate_code'])


def downgrade() -> None:
    with op.batch_alter_table('admin_users') as batch:
        batch.drop_index('ix_admin_users_directorate_code')
        batch.drop_constraint('fk_admin_users_directorate_code_directorates', type_='foreignkey')
        batch.drop_column('must_change_password')
        batch.drop_column('directorate_code')
