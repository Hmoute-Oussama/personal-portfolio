"""meeting retention deadline

Revision ID: 7c1f4a9e2b10
Revises: d81fef86dd9c
Create Date: 2026-11-29
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "7c1f4a9e2b10"
down_revision: str | None = "d81fef86dd9c"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "meeting_requests",
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.execute(
        "UPDATE meeting_requests SET expires_at = updated_at + INTERVAL '365 days' "
        "WHERE expires_at IS NULL"
    )
    op.alter_column("meeting_requests", "expires_at", nullable=False)
    op.create_index(
        "meeting_requests_expiry_idx", "meeting_requests", ["expires_at"], unique=False
    )


def downgrade() -> None:
    op.drop_index("meeting_requests_expiry_idx", table_name="meeting_requests")
    op.drop_column("meeting_requests", "expires_at")
