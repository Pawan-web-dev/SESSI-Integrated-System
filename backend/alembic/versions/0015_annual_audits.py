"""annual audits: audits and audit_documents

Revision ID: 0015
Revises: 0014
Create Date: 2026-12-03 10:00:00
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0015'
down_revision: str | None = '0014'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    if 'audits' in sa.inspect(op.get_bind()).get_table_names():
        return  # already created on this database before the revision numbers were sorted out
    op.create_table(
        'audits',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('ref', sa.String(length=20), nullable=False),
        sa.Column('employer_id', sa.Integer(), nullable=False),
        sa.Column('year', sa.Integer(), nullable=False),
        sa.Column('due_date', sa.Date(), nullable=False),
        sa.Column('status', sa.String(length=20), nullable=False),
        sa.Column('submitted_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('assessed_contribution', sa.Integer(), nullable=True),
        sa.Column('paid_contribution', sa.Integer(), nullable=True),
        sa.Column('shortfall', sa.Integer(), nullable=True),
        sa.Column('penalty', sa.Integer(), nullable=True),
        sa.Column('total_due', sa.Integer(), nullable=True),
        sa.Column('remarks', sa.Text(), nullable=True),
        sa.Column('assessed_by', sa.String(length=80), nullable=True),
        sa.Column('assessed_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('settled_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('settlement_ref', sa.String(length=60), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['employer_id'], ['employers.id'], name=op.f('fk_audits_employer_id_employers')),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_audits')),
        sa.UniqueConstraint('employer_id', 'year', name=op.f('uq_audits_employer_id')),
        sa.UniqueConstraint('ref', name=op.f('uq_audits_ref')),
    )
    op.create_index(op.f('ix_audits_employer_id'), 'audits', ['employer_id'], unique=False)
    op.create_index(op.f('ix_audits_status'), 'audits', ['status'], unique=False)
    op.create_table(
        'audit_documents',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('audit_id', sa.Integer(), nullable=False),
        sa.Column('doc_type', sa.String(length=12), nullable=False),
        sa.Column('file_name', sa.String(length=200), nullable=False),
        sa.Column('file_id', sa.String(length=36), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['audit_id'], ['audits.id'], name=op.f('fk_audit_documents_audit_id_audits')),
        sa.ForeignKeyConstraint(['file_id'], ['stored_files.id'], name=op.f('fk_audit_documents_file_id_stored_files')),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_audit_documents')),
        sa.UniqueConstraint('audit_id', 'doc_type', name=op.f('uq_audit_documents_audit_id')),
    )
    op.create_index(op.f('ix_audit_documents_audit_id'), 'audit_documents', ['audit_id'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_audit_documents_audit_id'), table_name='audit_documents')
    op.drop_table('audit_documents')
    op.drop_index(op.f('ix_audits_status'), table_name='audits')
    op.drop_index(op.f('ix_audits_employer_id'), table_name='audits')
    op.drop_table('audits')
