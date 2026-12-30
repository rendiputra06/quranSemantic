"""Add search_settings singleton table.

Revision ID: 0002_search_settings
Revises: 0001_initial_schema
Create Date: 2026-12-30
"""
from __future__ import annotations

from alembic import op
import sqlalchemy as sa

revision = "0002_search_settings"
down_revision = "0001_initial_schema"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "search_settings",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column(
            "default_semantic_model",
            sa.String(length=32),
            nullable=False,
            server_default="word2vec",
        ),
        sa.Column("threshold_word2vec", sa.Float(), nullable=False, server_default="0.35"),
        sa.Column("threshold_fasttext", sa.Float(), nullable=False, server_default="0.35"),
        sa.Column("threshold_glove", sa.Float(), nullable=False, server_default="0.55"),
        sa.Column("threshold_ensemble", sa.Float(), nullable=False, server_default="0.4"),
        sa.Column(
            "use_adaptive_threshold",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
        sa.Column(
            "combo_default",
            sa.String(length=32),
            nullable=False,
            server_default="w2v_ft",
        ),
        sa.Column("combo_weight_w2v", sa.Float(), nullable=False, server_default="1.0"),
        sa.Column("combo_weight_ft", sa.Float(), nullable=False, server_default="1.0"),
        sa.Column("combo_weight_glove", sa.Float(), nullable=False, server_default="1.0"),
        sa.Column("combo_voting_bonus", sa.Float(), nullable=False, server_default="0.05"),
        sa.Column(
            "combo_require_both",
            sa.Boolean(),
            nullable=False,
            server_default=sa.true(),
        ),
        sa.Column(
            "combo_use_voting_filter",
            sa.Boolean(),
            nullable=False,
            server_default=sa.true(),
        ),
        sa.Column("default_page_size", sa.Integer(), nullable=False, server_default="20"),
        sa.Column("max_page_size", sa.Integer(), nullable=False, server_default="50"),
        sa.Column("max_regex_length", sa.Integer(), nullable=False, server_default="80"),
        sa.Column(
            "max_regex_scan_seconds",
            sa.Float(),
            nullable=False,
            server_default="1.0",
        ),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_by_id", sa.Integer(), nullable=True),
        sa.ForeignKeyConstraint(["updated_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )


def downgrade() -> None:
    op.drop_table("search_settings")

