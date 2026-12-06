import secrets

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.deps import OrgContext, get_current_user, get_org_context
from app.core.enums import Role
from app.db.session import get_db
from app.models import (
    AuditLog,
    Invitation,
    Membership,
    Organization,
    Project,
    ProjectCategory,
    ProjectMember,
    Task,
    TaskAssignee,
    User,
)
from app.schemas.auth import InviteRequest
from app.schemas.organization import (
    AISettingsOut,
    AuditEntryOut,
    CategoryCreate,
    CategoryOut,
    CategoryUpdate,
    InvitationOut,
    InviteResponse,
    MemberOut,
    MemberRoleUpdate,
    OrganizationCreate,
    OrganizationOut,
    OrganizationUpdate,
    UserOut,
)
from app.services.audit import log_action, log_from_ctx
from app.services.permissions import require_min_role

router = APIRouter(prefix="/organizations", tags=["organizations"])


def _org_out(db: Session, org: Organization, role: str) -> OrganizationOut:
    member_count = db.scalar(
        select(func.count(Membership.id)).where(Membership.organization_id == org.id)
    )
    project_count = db.scalar(
        select(func.count(Project.id)).where(
            Project.organization_id == org.id, Project.is_archived.is_(False)
        )
    )
    return OrganizationOut(
        id=org.id,
        name=org.name,
        description=org.description,
        ai_model=org.ai_model,
        role=role,
        member_count=member_count or 0,
        project_count=project_count or 0,
        created_at=org.created_at,
    )


@router.post("", response_model=OrganizationOut, status_code=status.HTTP_201_CREATED)
def create_organization(
    payload: OrganizationCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> OrganizationOut:
    """Создание дополнительной организации. Создатель становится администратором."""
    org = Organization(
        name=payload.name.strip(),
        description=payload.description.strip(),
        created_by_id=user.id,
    )
    db.add(org)
    db.flush()
    db.add(Membership(organization_id=org.id, user_id=user.id, role=Role.ADMIN.value))
    log_action(
        db,
        organization_id=org.id,
        user_id=user.id,
        action="organization.created",
        entity_type="organization",
        entity_id=org.id,
    )
    db.commit()
    db.refresh(org)
    return _org_out(db, org, Role.ADMIN.value)


@router.get("", response_model=list[OrganizationOut])
def list_my_organizations(
    ctx: OrgContext = Depends(get_org_context), db: Session = Depends(get_db)
) -> list[OrganizationOut]:
    rows = db.execute(
        select(Membership, Organization)
        .join(Organization, Organization.id == Membership.organization_id)
        .where(Membership.user_id == ctx.user_id)
        .order_by(Organization.name)
    ).all()
    return [_org_out(db, org, membership.role) for membership, org in rows]


@router.get("/current", response_model=OrganizationOut)
def current_organization(
    ctx: OrgContext = Depends(get_org_context), db: Session = Depends(get_db)
) -> OrganizationOut:
    return _org_out(db, ctx.organization, ctx.role)


@router.patch("/current", response_model=OrganizationOut)
def update_current_organization(
    payload: OrganizationUpdate,
    ctx: OrgContext = Depends(get_org_context),
    db: Session = Depends(get_db),
) -> OrganizationOut:
    require_min_role(ctx, Role.ADMIN)
    org = ctx.organization
    data = payload.model_dump(exclude_unset=True)
    if "name" in data and data["name"]:
        org.name = str(data["name"]).strip()
    if "description" in data and data["description"] is not None:
        org.description = str(data["description"])
    if "ai_model" in data:
        org.ai_model = (data["ai_model"] or None)
    log_from_ctx(db, ctx, "organization.updated", "organization", org.id, data)
    db.commit()
    db.refresh(org)
    return _org_out(db, org, ctx.role)


@router.get("/current/members", response_model=list[MemberOut])
def list_members(
    ctx: OrgContext = Depends(get_org_context), db: Session = Depends(get_db)
) -> list[MemberOut]:
    rows = db.execute(
        select(Membership, User)
        .join(User, User.id == Membership.user_id)
        .where(Membership.organization_id == ctx.organization_id)
        .order_by(User.full_name)
    ).all()
    return [
        MemberOut(
            user=UserOut.model_validate(user),
            role=membership.role,
            created_at=membership.created_at,
        )
        for membership, user in rows
    ]


@router.post("/current/members/invite", response_model=InviteResponse)
def invite_member(
    payload: InviteRequest,
    ctx: OrgContext = Depends(get_org_context),
    db: Session = Depends(get_db),
) -> InviteResponse:
    require_min_role(ctx, Role.ADMIN)
    email = payload.email.lower().strip()
    role = Role(payload.role).value

    user = db.execute(select(User).where(func.lower(User.email) == email)).scalar_one_or_none()
    if user is not None:
        existing = db.execute(
            select(Membership).where(
                Membership.organization_id == ctx.organization_id,
                Membership.user_id == user.id,
            )
        ).scalar_one_or_none()
        if existing is not None:
            raise HTTPException(status_code=409, detail="Пользователь уже состоит в организации")
        membership = Membership(
            organization_id=ctx.organization_id, user_id=user.id, role=role
        )
        db.add(membership)
        log_from_ctx(
            db,
            ctx,
            "member.invited",
            "user",
            user.id,
            {"email": email, "role": role},
        )
        db.commit()
        db.refresh(membership)
        return InviteResponse(
            status="added",
            message=f"{user.full_name} добавлен(а) в организацию",
            member=MemberOut(
                user=UserOut.model_validate(user),
                role=membership.role,
                created_at=membership.created_at,
            ),
        )

    invitation = db.execute(
        select(Invitation).where(
            Invitation.organization_id == ctx.organization_id,
            func.lower(Invitation.email) == email,
            Invitation.status == "pending",
        )
    ).scalar_one_or_none()

    if invitation is None:
        invitation = Invitation(
            organization_id=ctx.organization_id,
            email=email,
            role=role,
            token=secrets.token_urlsafe(24),
            invited_by_id=ctx.user_id,
        )
        db.add(invitation)
        db.commit()
        db.refresh(invitation)

    return InviteResponse(
        status="invited",
        message=(
            "Пользователь ещё не зарегистрирован. Приглашение создано: "
            "передайте ему ссылку для регистрации."
        ),
        invite_token=invitation.token,
    )


@router.get("/current/invitations", response_model=list[InvitationOut])
def list_invitations(
    ctx: OrgContext = Depends(get_org_context), db: Session = Depends(get_db)
) -> list[InvitationOut]:
    require_min_role(ctx, Role.ADMIN)
    invitations = (
        db.execute(
            select(Invitation)
            .where(
                Invitation.organization_id == ctx.organization_id,
                Invitation.status == "pending",
            )
            .order_by(Invitation.created_at.desc())
        )
        .scalars()
        .all()
    )
    return [
        InvitationOut(
            id=item.id,
            email=item.email,
            role=item.role,
            status=item.status,
            token=item.token,
            created_at=item.created_at,
        )
        for item in invitations
    ]


@router.delete("/current/invitations/{invitation_id}", response_model=dict)
def revoke_invitation(
    invitation_id: str,
    ctx: OrgContext = Depends(get_org_context),
    db: Session = Depends(get_db),
) -> dict:
    require_min_role(ctx, Role.ADMIN)
    invitation = db.get(Invitation, invitation_id)
    if invitation is None or invitation.organization_id != ctx.organization_id:
        raise HTTPException(status_code=404, detail="Приглашение не найдено")
    invitation.status = "revoked"
    db.commit()
    return {"message": "Приглашение отозвано"}


@router.patch("/current/members/{user_id}", response_model=MemberOut)
def update_member_role(
    user_id: str,
    payload: MemberRoleUpdate,
    ctx: OrgContext = Depends(get_org_context),
    db: Session = Depends(get_db),
) -> MemberOut:
    require_min_role(ctx, Role.ADMIN)
    try:
        new_role = Role(payload.role).value
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Недопустимая роль") from exc

    membership = db.execute(
        select(Membership).where(
            Membership.organization_id == ctx.organization_id,
            Membership.user_id == user_id,
        )
    ).scalar_one_or_none()
    if membership is None:
        raise HTTPException(status_code=404, detail="Участник не найден")

    if membership.user_id == ctx.user_id and new_role != Role.ADMIN.value:
        _ensure_not_last_admin(db, ctx.organization_id, ctx.user_id)

    membership.role = new_role
    log_from_ctx(db, ctx, "member.role_changed", "user", user_id, {"role": new_role})
    db.commit()
    db.refresh(membership)
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=404, detail="Пользователь не найден")
    return MemberOut(
        user=UserOut.model_validate(user),
        role=membership.role,
        created_at=membership.created_at,
    )


@router.delete("/current/members/{user_id}", response_model=dict)
def remove_member(
    user_id: str,
    ctx: OrgContext = Depends(get_org_context),
    db: Session = Depends(get_db),
) -> dict:
    require_min_role(ctx, Role.ADMIN)
    if user_id == ctx.user_id:
        raise HTTPException(status_code=400, detail="Нельзя удалить себя из организации")

    membership = db.execute(
        select(Membership).where(
            Membership.organization_id == ctx.organization_id,
            Membership.user_id == user_id,
        )
    ).scalar_one_or_none()
    if membership is None:
        raise HTTPException(status_code=404, detail="Участник не найден")
    if membership.role == Role.ADMIN.value:
        _ensure_not_last_admin(db, ctx.organization_id, user_id)

    project_ids = select(Project.id).where(Project.organization_id == ctx.organization_id)
    db.query(ProjectMember).filter(
        ProjectMember.user_id == user_id, ProjectMember.project_id.in_(project_ids)
    ).delete(synchronize_session=False)
    task_ids = select(Task.id).where(Task.project_id.in_(project_ids))
    db.query(TaskAssignee).filter(
        TaskAssignee.user_id == user_id, TaskAssignee.task_id.in_(task_ids)
    ).delete(synchronize_session=False)

    db.delete(membership)
    log_from_ctx(db, ctx, "member.removed", "user", user_id)
    db.commit()
    return {"message": "Участник удалён из организации"}


def _ensure_not_last_admin(db: Session, organization_id: str, user_id: str) -> None:
    admins = db.scalar(
        select(func.count(Membership.id)).where(
            Membership.organization_id == organization_id,
            Membership.role == Role.ADMIN.value,
            Membership.user_id != user_id,
        )
    )
    if not admins:
        raise HTTPException(
            status_code=400, detail="В организации должен остаться хотя бы один администратор"
        )


@router.get("/current/categories", response_model=list[CategoryOut])
def list_categories(
    ctx: OrgContext = Depends(get_org_context), db: Session = Depends(get_db)
) -> list[CategoryOut]:
    categories = (
        db.execute(
            select(ProjectCategory)
            .where(ProjectCategory.organization_id == ctx.organization_id)
            .order_by(ProjectCategory.name)
        )
        .scalars()
        .all()
    )
    return [CategoryOut.model_validate(item) for item in categories]


@router.post("/current/categories", response_model=CategoryOut, status_code=201)
def create_category(
    payload: CategoryCreate,
    ctx: OrgContext = Depends(get_org_context),
    db: Session = Depends(get_db),
) -> CategoryOut:
    require_min_role(ctx, Role.MANAGER)
    exists = db.execute(
        select(ProjectCategory).where(
            ProjectCategory.organization_id == ctx.organization_id,
            func.lower(ProjectCategory.name) == payload.name.lower().strip(),
        )
    ).scalar_one_or_none()
    if exists is not None:
        raise HTTPException(status_code=409, detail="Категория с таким названием уже существует")
    category = ProjectCategory(
        organization_id=ctx.organization_id,
        name=payload.name.strip(),
        color=payload.color,
    )
    db.add(category)
    db.commit()
    db.refresh(category)
    return CategoryOut.model_validate(category)


@router.patch("/current/categories/{category_id}", response_model=CategoryOut)
def update_category(
    category_id: str,
    payload: CategoryUpdate,
    ctx: OrgContext = Depends(get_org_context),
    db: Session = Depends(get_db),
) -> CategoryOut:
    require_min_role(ctx, Role.MANAGER)
    category = db.get(ProjectCategory, category_id)
    if category is None or category.organization_id != ctx.organization_id:
        raise HTTPException(status_code=404, detail="Категория не найдена")
    if payload.name is not None:
        category.name = payload.name.strip()
    if payload.color is not None:
        category.color = payload.color
    db.commit()
    db.refresh(category)
    return CategoryOut.model_validate(category)


@router.delete("/current/categories/{category_id}", response_model=dict)
def delete_category(
    category_id: str,
    ctx: OrgContext = Depends(get_org_context),
    db: Session = Depends(get_db),
) -> dict:
    require_min_role(ctx, Role.MANAGER)
    category = db.get(ProjectCategory, category_id)
    if category is None or category.organization_id != ctx.organization_id:
        raise HTTPException(status_code=404, detail="Категория не найдена")
    db.query(Project).filter(Project.category_id == category.id).update(
        {Project.category_id: None}, synchronize_session=False
    )
    db.delete(category)
    db.commit()
    return {"message": "Категория удалена"}


@router.get("/current/ai-settings", response_model=AISettingsOut)
def ai_settings(
    ctx: OrgContext = Depends(get_org_context), db: Session = Depends(get_db)
) -> AISettingsOut:
    from app.core.config import get_settings

    settings = get_settings()
    return AISettingsOut(
        model=ctx.organization.ai_model or settings.ollama_model,
        available_model=settings.ollama_model,
        mock=settings.ai_mock,
    )


@router.get("/current/audit", response_model=list[AuditEntryOut])
def audit_log(
    limit: int = 100,
    ctx: OrgContext = Depends(get_org_context),
    db: Session = Depends(get_db),
) -> list[AuditEntryOut]:
    require_min_role(ctx, Role.ADMIN)
    rows = db.execute(
        select(AuditLog, User)
        .outerjoin(User, User.id == AuditLog.user_id)
        .where(AuditLog.organization_id == ctx.organization_id)
        .order_by(AuditLog.created_at.desc())
        .limit(min(max(limit, 1), 500))
    ).all()
    return [
        AuditEntryOut(
            id=entry.id,
            action=entry.action,
            entity_type=entry.entity_type,
            entity_id=entry.entity_id,
            details=entry.details,
            created_at=entry.created_at,
            user_name=user.full_name if user else None,
        )
        for entry, user in rows
    ]
