"""Add evaluation_queries, evaluation_relevant_verses, evaluation_results, and evaluation_logs tables.

Revision ID: 0003_evaluation_tables
Revises: 0002_search_settings
Create Date: 2026-12-30
"""
from __future__ import annotations

from alembic import op
import sqlalchemy as sa

revision = "0003_evaluation_tables"
down_revision = "0002_search_settings"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "evaluation_queries",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("text", sa.String(length=255), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_by_id", sa.Integer(), nullable=True),
        sa.ForeignKeyConstraint(["created_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("text"),
    )
    op.create_index(
        "ix_evaluation_queries_text", "evaluation_queries", ["text"], unique=True
    )

    op.create_table(
        "evaluation_relevant_verses",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("query_id", sa.Integer(), nullable=False),
        sa.Column("verse_ref", sa.String(length=16), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["query_id"], ["evaluation_queries.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("query_id", "verse_ref", name="uq_eval_query_verse_ref"),
    )
    op.create_index(
        "ix_evaluation_relevant_verses_query_id",
        "evaluation_relevant_verses",
        ["query_id"],
        unique=False,
    )

    op.create_table(
        "evaluation_results",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("query_id", sa.Integer(), nullable=False),
        sa.Column("method", sa.String(length=40), nullable=False),
        sa.Column("label", sa.String(length=80), nullable=False),
        sa.Column("threshold_used", sa.Float(), nullable=True),
        sa.Column("result_limit", sa.Integer(), nullable=True),
        sa.Column("true_positive", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("false_positive", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("false_negative", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("precision", sa.Float(), nullable=False, server_default="0.0"),
        sa.Column("recall", sa.Float(), nullable=False, server_default="0.0"),
        sa.Column("f1", sa.Float(), nullable=False, server_default="0.0"),
        sa.Column("exec_time_ms", sa.Float(), nullable=False, server_default="0.0"),
        sa.Column("total_relevant", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("total_found", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("evaluated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("evaluated_by_id", sa.Integer(), nullable=True),
        sa.ForeignKeyConstraint(
            ["evaluated_by_id"], ["users.id"], ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["query_id"], ["evaluation_queries.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_evaluation_results_query_id",
        "evaluation_results",
        ["query_id"],
        unique=False,
    )
    op.create_index(
        "ix_evaluation_results_method",
        "evaluation_results",
        ["method"],
        unique=False,
    )
    op.create_index(
        "ix_evaluation_results_evaluated_at",
        "evaluation_results",
        ["evaluated_at"],
        unique=False,
    )

    op.create_table(
        "evaluation_logs",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("query_id", sa.Integer(), nullable=False),
        sa.Column("method", sa.String(length=40), nullable=False),
        sa.Column("old_f1", sa.Float(), nullable=True),
        sa.Column("new_f1", sa.Float(), nullable=False),
        sa.Column("changed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("changed_by_id", sa.Integer(), nullable=True),
        sa.ForeignKeyConstraint(
            ["changed_by_id"], ["users.id"], ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["query_id"], ["evaluation_queries.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_evaluation_logs_query_id", "evaluation_logs", ["query_id"], unique=False
    )
    op.create_index(
        "ix_evaluation_logs_changed_at",
        "evaluation_logs",
        ["changed_at"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_evaluation_logs_changed_at", table_name="evaluation_logs")
    op.drop_index("ix_evaluation_logs_query_id", table_name="evaluation_logs")
    op.drop_table("evaluation_logs")

    op.drop_index("ix_evaluation_results_evaluated_at", table_name="evaluation_results")
    op.drop_index("ix_evaluation_results_method", table_name="evaluation_results")
    op.drop_index("ix_evaluation_results_query_id", table_name="evaluation_results")
    op.drop_table("evaluation_results")

    op.drop_index(
        "ix_evaluation_relevant_verses_query_id",
        table_name="evaluation_relevant_verses",
    )
    op.drop_table("evaluation_relevant_verses")

    op.drop_index("ix_evaluation_queries_text", table_name="evaluation_queries")
    op.drop_table("evaluation_queries")

