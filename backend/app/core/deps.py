from dataclasses import dataclass

import jwt
from fastapi import Depends, Header, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import decode_access_token
from app.db.session import get_db
from app.models import Membership, Organization, User

bearer_scheme = HTTPBearer(auto_error=False)


def _unauthorized(detail: str = "Не удалось проверить учётные данные") -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if credentials is None or not credentials.credentials:
        raise _unauthorized()

    try:
        payload = decode_access_token(credentials.credentials)
    except jwt.ExpiredSignatureError as exc:
        raise _unauthorized("Срок действия сессии истёк, войдите заново") from exc
    except jwt.PyJWTError as exc:
        raise _unauthorized() from exc

    user_id = payload.get("sub")
    if not user_id:
        raise _unauthorized()

    user = db.get(User, user_id)
    if user is None or not user.is_active:
        raise _unauthorized()
    return user


@dataclass
class OrgContext:
    user: User
    organization: Organization
    membership: Membership

    @property
    def role(self) -> str:
        return self.membership.role

    @property
    def organization_id(self) -> str:
        return self.organization.id

    @property
    def user_id(self) -> str:
        return self.user.id


def get_org_context(
    x_organization_id: str | None = Header(default=None, alias="X-Organization-Id"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> OrgContext:
    memberships = (
        db.execute(select(Membership).where(Membership.user_id == user.id))
        .scalars()
        .all()
    )
    if not memberships:
        raise HTTPException(status_code=400, detail="Пользователь не состоит ни в одной организации")

    if x_organization_id:
        membership = next((m for m in memberships if m.organization_id == x_organization_id), None)
        if membership is None:
            raise HTTPException(status_code=403, detail="Нет доступа к указанной организации")
    elif len(memberships) == 1:
        membership = memberships[0]
    else:
        raise HTTPException(
            status_code=400,
            detail="Не выбрана организация: передайте заголовок X-Organization-Id",
        )

    organization = db.get(Organization, membership.organization_id)
    if organization is None:
        raise HTTPException(status_code=404, detail="Организация не найдена")

    return OrgContext(user=user, organization=organization, membership=membership)
