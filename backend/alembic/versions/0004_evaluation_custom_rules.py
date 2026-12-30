"""Add evaluation_custom_rules table for V4 baseline rules.

Revision ID: 0004_evaluation_custom_rules
Revises: 0003_evaluation_tables
Create Date: 2026-12-30
"""
from __future__ import annotations

from alembic import op
import sqlalchemy as sa

revision = "0004_evaluation_custom_rules"
down_revision = "0003_evaluation_tables"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "evaluation_custom_rules",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("topic", sa.String(length=255), nullable=False),
        sa.Column("w2v_threshold", sa.Float(), nullable=False),
        sa.Column("ft_threshold", sa.Float(), nullable=False),
        sa.Column("glove_threshold", sa.Float(), nullable=False),
        sa.Column("precision", sa.Float(), nullable=False, server_default="0.0"),
        sa.Column("recall", sa.Float(), nullable=False, server_default="0.0"),
        sa.Column("f1_score", sa.Float(), nullable=False, server_default="0.0"),
        sa.Column("tp", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("fp", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("fn", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("notes", sa.String(length=255), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_by_id", sa.Integer(), nullable=True),
        sa.ForeignKeyConstraint(
            ["updated_by_id"], ["users.id"], ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "topic",
            "w2v_threshold",
            "ft_threshold",
            "glove_threshold",
            name="uq_eval_custom_rule_key",
        ),
    )
    op.create_index(
        "ix_evaluation_custom_rules_topic",
        "evaluation_custom_rules",
        ["topic"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(
        "ix_evaluation_custom_rules_topic", table_name="evaluation_custom_rules"
    )
    op.drop_table("evaluation_custom_rules")

