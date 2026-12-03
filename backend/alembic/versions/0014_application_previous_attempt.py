"""registration_applications.previous_application_id: links a resubmitted application to the rejected one before it

Revision ID: 0014
Revises: 0013
Create Date: 2026-12-03 15:00:00
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0014'
down_revision: str | None = '0013'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table('registration_applications') as batch:
        batch.add_column(sa.Column('previous_application_id', sa.Integer(), nullable=True))
        batch.create_foreign_key('fk_registration_applications_previous', 'registration_applications', ['previous_application_id'], ['id'])
        batch.create_index('ix_registration_applications_previous_application_id', ['previous_application_id'])


def downgrade() -> None:
    with op.batch_alter_table('registration_applications') as batch:
        batch.drop_index('ix_registration_applications_previous_application_id')
        batch.drop_constraint('fk_registration_applications_previous', type_='foreignkey')
        batch.drop_column('previous_application_id')
