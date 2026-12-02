"""employees.updated_at: lets partner systems (HIMS) fetch only what changed since their last sync

Revision ID: 0011
Revises: 0010
Create Date: 2026-12-02 12:00:00
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0011'
down_revision: str | None = '0010'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column('employees', sa.Column('updated_at', sa.DateTime(timezone=True), nullable=True))
    op.execute('UPDATE employees SET updated_at = created_at')


def downgrade() -> None:
    op.drop_column('employees', 'updated_at')
