import secrets
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.core.enums import Role
from app.core.security import create_access_token, hash_password, verify_password
from app.db.base import utcnow
from app.db.session import get_db
from app.models import Invitation, Membership, Organization, PasswordResetToken, User
from app.schemas.auth import (
    LoginRequest,
    PasswordResetConfirm,
    PasswordResetRequest,
    PasswordResetRequestResponse,
    RegisterRequest,
    TokenResponse,
)
from app.schemas.organization import MeOut, OrgMembershipOut
from app.schemas.organization import UserOut
from app.services.audit import log_action

router = APIRouter(prefix="/auth", tags=["auth"])


def _token_response(user: User) -> TokenResponse:
    token, expires_in = create_access_token(user.id)
    return TokenResponse(access_token=token, expires_in=expires_in)


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)) -> TokenResponse:
    email = payload.email.lower().strip()
    existing = db.execute(select(User).where(func.lower(User.email) == email)).scalar_one_or_none()
    if existing is not None:
        raise HTTPException(status_code=409, detail="Пользователь с таким email уже зарегистрирован")

    # Новые пользователи попадают в систему только по приглашению организации
    # (FR-004). Свободная регистрация допускается лишь для первого пользователя —
    # администратора, который затем рассылает приглашения.
    if not payload.invite_token:
        users_count = db.scalar(select(func.count(User.id))) or 0
        if users_count > 0:
            raise HTTPException(
                status_code=403,
                detail=(
                    "Регистрация доступна только по приглашению администратора организации. "
                    "Попросите ссылку-приглашение."
                ),
            )

    invitation: Invitation | None = None
    if payload.invite_token:
        invitation = db.execute(
            select(Invitation).where(
                Invitation.token == payload.invite_token, Invitation.status == "pending"
            )
        ).scalar_one_or_none()
        if invitation is None:
            raise HTTPException(status_code=400, detail="Приглашение недействительно или уже использовано")
        if invitation.email.lower() != email:
            raise HTTPException(
                status_code=400, detail="Email не совпадает с адресом, на который выписано приглашение"
            )

    user = User(
        email=email,
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
    )
    db.add(user)
    db.flush()

    if invitation is not None:
        organization = db.get(Organization, invitation.organization_id)
        if organization is None:
            raise HTTPException(status_code=400, detail="Организация приглашения не найдена")
        db.add(
            Membership(organization_id=organization.id, user_id=user.id, role=invitation.role)
        )
        invitation.status = "accepted"
        log_action(
            db,
            organization_id=organization.id,
            user_id=user.id,
            action="member.joined",
            entity_type="user",
            entity_id=user.id,
        )
    else:
        org_name = (payload.organization_name or "Моя организация").strip()
        organization = Organization(name=org_name, created_by_id=user.id)
        db.add(organization)
        db.flush()
        db.add(
            Membership(
                organization_id=organization.id, user_id=user.id, role=Role.ADMIN.value
            )
        )
        log_action(
            db,
            organization_id=organization.id,
            user_id=user.id,
            action="organization.created",
            entity_type="organization",
            entity_id=organization.id,
        )

    log_action(
        db,
        organization_id=organization.id,
        user_id=user.id,
        action="user.registered",
        entity_type="user",
        entity_id=user.id,
    )
    db.commit()
    return _token_response(user)


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> TokenResponse:
    email = payload.email.lower().strip()
    user = db.execute(select(User).where(func.lower(User.email) == email)).scalar_one_or_none()
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Неверный email или пароль")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="Учётная запись отключена")
    db.commit()
    return _token_response(user)


@router.get("/me", response_model=MeOut)
def me(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> MeOut:
    memberships = (
        db.execute(
            select(Membership, Organization)
            .join(Organization, Organization.id == Membership.organization_id)
            .where(Membership.user_id == user.id)
            .order_by(Organization.name)
        )
        .all()
    )
    return MeOut(
        user=UserOut.model_validate(user),
        organizations=[
            OrgMembershipOut(id=org.id, name=org.name, role=membership.role)
            for membership, org in memberships
        ],
    )


@router.patch("/me", response_model=UserOut)
def update_me(
    payload: dict,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserOut:
    full_name = payload.get("full_name")
    if full_name is not None:
        full_name = str(full_name).strip()
        if not full_name:
            raise HTTPException(status_code=422, detail="Имя не может быть пустым")
        user.full_name = full_name

    new_password = payload.get("new_password")
    if new_password:
        current_password = payload.get("current_password") or ""
        if not verify_password(current_password, user.password_hash):
            raise HTTPException(status_code=400, detail="Текущий пароль указан неверно")
        if len(str(new_password)) < 8:
            raise HTTPException(status_code=422, detail="Новый пароль должен содержать минимум 8 символов")
        user.password_hash = hash_password(str(new_password))

    db.commit()
    db.refresh(user)
    return UserOut.model_validate(user)


@router.post("/password-reset/request", response_model=PasswordResetRequestResponse)
def request_password_reset(
    payload: PasswordResetRequest, db: Session = Depends(get_db)
) -> PasswordResetRequestResponse:
    from app.core.config import get_settings

    user = db.execute(
        select(User).where(func.lower(User.email) == payload.email.lower().strip())
    ).scalar_one_or_none()

    reset_token: str | None = None
    if user is not None:
        reset_token = secrets.token_urlsafe(32)
        db.add(
            PasswordResetToken(
                user_id=user.id,
                token=reset_token,
                expires_at=utcnow() + timedelta(hours=1),
            )
        )
        db.commit()

    settings = get_settings()
    return PasswordResetRequestResponse(
        message="Если пользователь с таким email существует, ссылка для сброса пароля сформирована.",
        reset_token=reset_token if settings.dev_mode else None,
    )


@router.post("/password-reset/confirm", response_model=dict)
def confirm_password_reset(
    payload: PasswordResetConfirm, db: Session = Depends(get_db)
) -> dict:
    reset = db.execute(
        select(PasswordResetToken).where(PasswordResetToken.token == payload.token)
    ).scalar_one_or_none()
    now = utcnow()
    if reset is None or reset.used or reset.expires_at < now:
        raise HTTPException(status_code=400, detail="Токен сброса недействителен или истёк")

    user = db.get(User, reset.user_id)
    if user is None:
        raise HTTPException(status_code=400, detail="Пользователь не найден")

    user.password_hash = hash_password(payload.new_password)
    reset.used = True
    db.commit()
    return {"message": "Пароль изменён. Войдите с новым паролем."}
