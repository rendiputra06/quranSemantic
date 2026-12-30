"""Rename ensemble -> multiview, drop lexical/regex columns & FTS5 table, clean ontology rows.

Revision ID: 0005_multiview_cleanup
Revises: 0004_evaluation_custom_rules
Create Date: 2026-12-30
"""
from __future__ import annotations

from alembic import op
import sqlalchemy as sa

revision = "0005_multiview_cleanup"
down_revision = "0004_evaluation_custom_rules"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("search_settings") as batch_op:
        batch_op.alter_column(
            "threshold_ensemble",
            new_column_name="threshold_multiview",
            existing_type=sa.Float(),
            existing_nullable=False,
        )
        batch_op.drop_column("max_regex_length")
        batch_op.drop_column("max_regex_scan_seconds")

    op.execute(
        "UPDATE search_settings SET default_semantic_model = 'multiview' "
        "WHERE default_semantic_model = 'ensemble'"
    )
    op.execute(
        "UPDATE search_settings SET combo_default = 'multiview3' "
        "WHERE combo_default = 'ensemble3'"
    )
    op.execute(
        "UPDATE evaluation_results "
        "SET method = REPLACE(method, 'ensemble', 'multiview'), "
        "    label = REPLACE(label, 'Ensemble', 'Multi-View') "
        "WHERE method LIKE '%ensemble%'"
    )
    op.execute(
        "UPDATE evaluation_logs "
        "SET method = REPLACE(method, 'ensemble', 'multiview') "
        "WHERE method LIKE '%ensemble%'"
    )
    op.execute(
        "DELETE FROM evaluation_results "
        "WHERE method = 'lexical' OR method LIKE 'ontology_%'"
    )
    op.execute(
        "DELETE FROM evaluation_logs "
        "WHERE method = 'lexical' OR method LIKE 'ontology_%'"
    )
    op.execute("DROP TABLE IF EXISTS verses_fts")


def downgrade() -> None:
    with op.batch_alter_table("search_settings") as batch_op:
        batch_op.alter_column(
            "threshold_multiview",
            new_column_name="threshold_ensemble",
            existing_type=sa.Float(),
            existing_nullable=False,
        )
        batch_op.add_column(
            sa.Column(
                "max_regex_length", sa.Integer(), nullable=False, server_default="80"
            )
        )
        batch_op.add_column(
            sa.Column(
                "max_regex_scan_seconds",
                sa.Float(),
                nullable=False,
                server_default="1.0",
            )
        )

    op.execute(
        "UPDATE search_settings SET default_semantic_model = 'ensemble' "
        "WHERE default_semantic_model = 'multiview'"
    )
    op.execute(
        "UPDATE search_settings SET combo_default = 'ensemble3' "
        "WHERE combo_default = 'multiview3'"
    )
    op.execute(
        "UPDATE evaluation_results "
        "SET method = REPLACE(method, 'multiview', 'ensemble'), "
        "    label = REPLACE(label, 'Multi-View', 'Ensemble') "
        "WHERE method LIKE '%multiview%'"
    )
    op.execute(
        "UPDATE evaluation_logs "
        "SET method = REPLACE(method, 'multiview', 'ensemble') "
        "WHERE method LIKE '%multiview%'"
    )

