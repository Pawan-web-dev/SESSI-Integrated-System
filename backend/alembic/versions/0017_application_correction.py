"""send-back-for-correction flow: correction_round on applications; drop the unused "register again" link columns

Revision ID: 0017
Revises: 0016
Create Date: 2026-12-04 10:00:00
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0017'
down_revision: str | None = '0016'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table('registration_applications') as batch:
        batch.add_column(sa.Column('correction_round', sa.Integer(), nullable=False, server_default='0'))
        batch.drop_index('ix_registration_applications_previous_application_id')
        batch.drop_constraint('fk_registration_applications_previous', type_='foreignkey')
        batch.drop_column('previous_application_id')
        batch.drop_column('documents_reviewed')


def downgrade() -> None:
    with op.batch_alter_table('registration_applications') as batch:
        batch.add_column(sa.Column('documents_reviewed', sa.Boolean(), nullable=False, server_default=sa.false()))
        batch.add_column(sa.Column('previous_application_id', sa.Integer(), nullable=True))
        batch.create_foreign_key('fk_registration_applications_previous', 'registration_applications', ['previous_application_id'], ['id'])
        batch.create_index('ix_registration_applications_previous_application_id', ['previous_application_id'])
        batch.drop_column('correction_round')
