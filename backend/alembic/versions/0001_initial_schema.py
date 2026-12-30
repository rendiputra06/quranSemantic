"""Initial schema including SQLite FTS5 virtual table for lexical search.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-30
"""
from __future__ import annotations

from alembic import op
import sqlalchemy as sa

revision = "0001_initial_schema"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("username", sa.String(length=64), nullable=False),
        sa.Column("email", sa.String(length=255), nullable=False),
        sa.Column("full_name", sa.String(length=120), nullable=False, server_default=""),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
        sa.Column("role", sa.String(length=20), nullable=False, server_default="user"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_login_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_users_username", "users", ["username"], unique=True)
    op.create_index("ix_users_email", "users", ["email"], unique=True)
    op.create_index("ix_users_role", "users", ["role"], unique=False)

    op.create_table(
        "surahs",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("surah_number", sa.Integer(), nullable=False),
        sa.Column("name_arabic", sa.String(length=120), nullable=False),
        sa.Column("name_latin", sa.String(length=120), nullable=False),
        sa.Column("meaning_id", sa.String(length=160), nullable=False, server_default=""),
        sa.Column("total_ayah", sa.Integer(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_surahs_surah_number", "surahs", ["surah_number"], unique=True)

    op.create_table(
        "verses",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("surah_number", sa.Integer(), nullable=False),
        sa.Column("verse_number", sa.Integer(), nullable=False),
        sa.Column("arabic_text", sa.Text(), nullable=False),
        sa.Column("translation_id", sa.Text(), nullable=False),
        sa.Column("tafsir_kemenag", sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(["surah_number"], ["surahs.surah_number"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("surah_number", "verse_number", name="uq_verses_surah_verse"),
    )
    op.create_index("ix_verses_surah_number", "verses", ["surah_number"], unique=False)

    op.create_table(
        "search_logs",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("query", sa.String(length=200), nullable=False),
        sa.Column("mode", sa.String(length=32), nullable=False),
        sa.Column("surah_filter", sa.Integer(), nullable=True),
        sa.Column("result_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("duration_ms", sa.Float(), nullable=False, server_default="0"),
        sa.Column("user_id", sa.Integer(), nullable=True),
        sa.Column("ip_hash", sa.String(length=64), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_search_logs_query", "search_logs", ["query"], unique=False)
    op.create_index("ix_search_logs_mode", "search_logs", ["mode"], unique=False)
    op.create_index("ix_search_logs_created_at", "search_logs", ["created_at"], unique=False)

    op.create_table(
        "audit_logs",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("actor_id", sa.Integer(), nullable=True),
        sa.Column("actor_username", sa.String(length=64), nullable=False, server_default="anonymous"),
        sa.Column("action", sa.String(length=80), nullable=False),
        sa.Column("target_type", sa.String(length=60), nullable=True),
        sa.Column("target_id", sa.String(length=80), nullable=True),
        sa.Column("details_json", sa.Text(), nullable=True),
        sa.Column("ip_address", sa.String(length=64), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["actor_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_audit_logs_action", "audit_logs", ["action"], unique=False)
    op.create_index("ix_audit_logs_created_at", "audit_logs", ["created_at"], unique=False)

    # SQLite FTS5 external content table for fast, safe lexical search
    op.execute(
        """
        CREATE VIRTUAL TABLE IF NOT EXISTS verses_fts USING fts5(
            translation_id,
            arabic_text,
            content='verses',
            content_rowid='id',
            tokenize='unicode61 remove_diacritics 2'
        );
        """
    )


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS verses_fts;")
    op.drop_index("ix_audit_logs_created_at", table_name="audit_logs")
    op.drop_index("ix_audit_logs_action", table_name="audit_logs")
    op.drop_table("audit_logs")
    op.drop_index("ix_search_logs_created_at", table_name="search_logs")
    op.drop_index("ix_search_logs_mode", table_name="search_logs")
    op.drop_index("ix_search_logs_query", table_name="search_logs")
    op.drop_table("search_logs")
    op.drop_index("ix_verses_surah_number", table_name="verses")
    op.drop_table("verses")
    op.drop_index("ix_surahs_surah_number", table_name="surahs")
    op.drop_table("surahs")
    op.drop_index("ix_users_role", table_name="users")
    op.drop_index("ix_users_email", table_name="users")
    op.drop_index("ix_users_username", table_name="users")
    op.drop_table("users")

