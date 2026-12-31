"""Add stopword_config singleton table.

Revision ID: 0006_stopword_config
Revises: 0005_multiview_cleanup
Create Date: 2026-12-31
"""
from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0006_stopword_config"
down_revision: Union[str, None] = "0005_multiview_cleanup"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "stopword_config",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("words_json", sa.Text(), nullable=False),
        sa.Column(
            "keep_orang",
            sa.Boolean(),
            nullable=False,
            server_default=sa.true(),
        ),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "updated_by_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )


def downgrade() -> None:
    op.drop_table("stopword_config")

