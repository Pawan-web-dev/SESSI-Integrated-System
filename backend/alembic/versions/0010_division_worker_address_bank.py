"""company division; worker city, current / permanent address and bank details (bank name, branch, IBAN)

Existing employers get their division filled in from their district.

Revision ID: 0010
Revises: 0009
Create Date: 2026-12-02 10:00:00
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0010'
down_revision: str | None = '0009'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    from app.services.master_data import SINDH_DIVISIONS

    op.add_column('employers', sa.Column('division', sa.String(length=40), nullable=True))
    employers = sa.table('employers', sa.column('district', sa.String), sa.column('division', sa.String))
    for division, districts in SINDH_DIVISIONS.items():
        op.execute(employers.update().where(employers.c.district.in_(districts)).values(division=division))

    op.add_column('employees', sa.Column('city', sa.String(length=80), nullable=True))
    op.add_column('employees', sa.Column('current_address', sa.String(length=300), nullable=True))
    op.add_column('employees', sa.Column('permanent_address', sa.String(length=300), nullable=True))
    op.add_column('employees', sa.Column('permanent_same_as_current', sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column('employees', sa.Column('bank_name', sa.String(length=80), nullable=True))
    op.add_column('employees', sa.Column('bank_branch', sa.String(length=120), nullable=True))
    op.add_column('employees', sa.Column('iban', sa.String(length=34), nullable=True))


def downgrade() -> None:
    for col in ('iban', 'bank_branch', 'bank_name', 'permanent_same_as_current', 'permanent_address', 'current_address', 'city'):
        op.drop_column('employees', col)
    op.drop_column('employers', 'division')
