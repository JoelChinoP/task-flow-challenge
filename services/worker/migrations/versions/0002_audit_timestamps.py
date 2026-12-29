"""Add updated_at and replace the deleted flag with deleted_at."""

import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("task_projection", sa.Column("updated_at", sa.DateTime(timezone=True)))
    op.add_column("task_projection", sa.Column("deleted_at", sa.DateTime(timezone=True)))
    # The exact times were not stored: use the last known change, and now for deletions.
    op.execute(
        "UPDATE task_projection SET"
        " updated_at = CASE WHEN deleted THEN now() ELSE coalesce(completed_at, created_at) END,"
        " deleted_at = CASE WHEN deleted THEN now() END"
    )
    op.alter_column("task_projection", "updated_at", nullable=False)
    op.drop_column("task_projection", "deleted")


def downgrade() -> None:
    op.add_column("task_projection", sa.Column("deleted", sa.Boolean()))
    op.execute("UPDATE task_projection SET deleted = deleted_at IS NOT NULL")
    op.alter_column("task_projection", "deleted", nullable=False)
    op.drop_column("task_projection", "deleted_at")
    op.drop_column("task_projection", "updated_at")
