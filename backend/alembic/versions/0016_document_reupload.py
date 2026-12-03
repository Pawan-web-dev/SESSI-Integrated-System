"""admin can ask for specific documents to be uploaded again when an application is rejected

Revision ID: 0016
Revises: 0015
Create Date: 2026-12-03 18:00:00
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0016'
down_revision: str | None = '0015'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column('application_documents', sa.Column('reupload_required', sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column('application_documents', sa.Column('reupload_note', sa.String(length=300), nullable=True))
    op.add_column('registration_applications', sa.Column('documents_reviewed', sa.Boolean(), nullable=False, server_default=sa.false()))


def downgrade() -> None:
    op.drop_column('registration_applications', 'documents_reviewed')
    op.drop_column('application_documents', 'reupload_note')
    op.drop_column('application_documents', 'reupload_required')
