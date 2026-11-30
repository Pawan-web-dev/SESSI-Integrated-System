"""file storage: keep uploaded bytes in the shared database (stored_file_blobs) instead of one machine's disk

Existing rows are marked backend='local' (their bytes are on the disk of the machine that took the upload);
`python -m app.migrate_files` copies them into the database.

Revision ID: 0009
Revises: 0008
Create Date: 2026-11-30 10:00:00
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0009'
down_revision: str | None = '0008'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column('stored_files', sa.Column('backend', sa.String(length=20), nullable=False, server_default='local'))
    op.create_table(
        'stored_file_blobs',
        sa.Column('file_id', sa.String(length=36), nullable=False),
        sa.Column('data', sa.LargeBinary(), nullable=False),
        sa.ForeignKeyConstraint(['file_id'], ['stored_files.id'], name=op.f('fk_stored_file_blobs_file_id_stored_files'), ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('file_id', name=op.f('pk_stored_file_blobs')),
    )


def downgrade() -> None:
    op.drop_table('stored_file_blobs')
    op.drop_column('stored_files', 'backend')
