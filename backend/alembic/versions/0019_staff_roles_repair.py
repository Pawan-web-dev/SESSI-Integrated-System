"""make sure admin_users has directorate_code and must_change_password (repairs a database that reports 0018 without having them)

Safe to run anywhere: it adds only what is missing, so a database where 0018 worked is left as it is.

Revision ID: 0019
Revises: 0018
Create Date: 2026-12-04 15:00:00
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0019'
down_revision: str | None = '0018'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    columns = {c['name'] for c in inspector.get_columns('admin_users')}
    with op.batch_alter_table('admin_users') as batch:
        if 'directorate_code' not in columns:
            batch.add_column(sa.Column('directorate_code', sa.String(length=3), nullable=True))
            batch.create_foreign_key('fk_admin_users_directorate_code_directorates', 'directorates', ['directorate_code'], ['code'])
        if 'must_change_password' not in columns:
            batch.add_column(sa.Column('must_change_password', sa.Boolean(), nullable=False, server_default=sa.false()))
    indexes = {i['name'] for i in sa.inspect(op.get_bind()).get_indexes('admin_users')}
    if 'ix_admin_users_directorate_code' not in indexes:
        op.create_index('ix_admin_users_directorate_code', 'admin_users', ['directorate_code'])


def downgrade() -> None:
    pass  # nothing to undo: 0018 owns these columns
