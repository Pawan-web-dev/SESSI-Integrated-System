"""Worker ID is stored as digits only: W-26-102-000003-8 -> 261020000038

Revision ID: 0013
Revises: 0012
Create Date: 2026-12-03 12:00:00
"""
from collections.abc import Sequence

from alembic import op

revision: str = '0013'
down_revision: str | None = '0012'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("UPDATE workers SET worker_no = REPLACE(REPLACE(worker_no, 'W', ''), '-', '') WHERE worker_no LIKE 'W-%'")


def downgrade() -> None:
    op.execute("UPDATE workers SET worker_no = 'W-' || SUBSTR(worker_no, 1, 2) || '-' || SUBSTR(worker_no, 3, 3) || '-' "
               "|| SUBSTR(worker_no, 6, 6) || '-' || SUBSTR(worker_no, 12, 1) WHERE worker_no NOT LIKE 'W-%'")
