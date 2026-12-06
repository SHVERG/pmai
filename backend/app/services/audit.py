import json

from sqlalchemy.orm import Session

from app.core.deps import OrgContext
from app.models import AuditLog


def log_action(
    db: Session,
    *,
    organization_id: str | None,
    user_id: str | None,
    action: str,
    entity_type: str,
    entity_id: str | None = None,
    details: dict | None = None,
) -> None:
    db.add(
        AuditLog(
            organization_id=organization_id,
            user_id=user_id,
            action=action,
            entity_type=entity_type,
            entity_id=entity_id,
            details=json.dumps(details, ensure_ascii=False) if details else None,
        )
    )


def log_from_ctx(
    db: Session,
    ctx: OrgContext,
    action: str,
    entity_type: str,
    entity_id: str | None = None,
    details: dict | None = None,
) -> None:
    log_action(
        db,
        organization_id=ctx.organization_id,
        user_id=ctx.user_id,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        details=details,
    )
