from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.deps import OrgContext, get_org_context
from app.core.enums import Role
from app.db.base import utcnow
from app.db.session import get_db
from app.models import AIConversation, AIMessage, AIProjectReview, Project, Task
from app.schemas.ai import (
    AIMessageOut,
    AIStatusOut,
    ChatRequest,
    ChatResponse,
    ConversationDetail,
    ConversationOut,
    PlanRequest,
    ProjectPlanOut,
    ProjectReviewOut,
)
from app.services import ai as ai_service
from app.services.audit import log_from_ctx
from app.services.permissions import get_project_for_read, require_min_role
from app.services.serializers import user_out  # noqa: F401  (используется в будущих расширениях)

router = APIRouter(prefix="/ai", tags=["ai"])


def _model_for_org(ctx: OrgContext) -> str:
    return ctx.organization.ai_model or get_settings().ollama_model


@router.get("/status", response_model=AIStatusOut)
async def ai_status(ctx: OrgContext = Depends(get_org_context)) -> AIStatusOut:
    settings = get_settings()
    reachable, detail = await ai_service.check_status()
    return AIStatusOut(
        enabled=True,
        mock=settings.ai_mock,
        model=_model_for_org(ctx),
        reachable=reachable,
        detail=detail,
    )


@router.post("/chat", response_model=ChatResponse)
async def chat(
    payload: ChatRequest,
    ctx: OrgContext = Depends(get_org_context),
    db: Session = Depends(get_db),
) -> ChatResponse:
    project: Project | None = None
    if payload.project_id:
        project = get_project_for_read(db, ctx, payload.project_id)

    conversation: AIConversation | None = None
    if payload.conversation_id:
        conversation = db.get(AIConversation, payload.conversation_id)
        if (
            conversation is None
            or conversation.organization_id != ctx.organization_id
            or conversation.user_id != ctx.user_id
        ):
            raise HTTPException(status_code=404, detail="Диалог не найден")
        if payload.project_id and conversation.project_id != payload.project_id:
            conversation.project_id = payload.project_id

    if conversation is None:
        title = payload.message.strip().replace("\n", " ")[:80]
        conversation = AIConversation(
            organization_id=ctx.organization_id,
            user_id=ctx.user_id,
            project_id=payload.project_id,
            title=title or "Новый диалог",
        )
        db.add(conversation)
        db.flush()

    db.add(
        AIMessage(conversation_id=conversation.id, role="user", content=payload.message.strip())
    )
    db.flush()

    tasks: list[Task] = []
    if project is not None:
        tasks = (
            db.execute(
                select(Task)
                .where(Task.project_id == project.id)
                .order_by(Task.position, Task.created_at)
                .limit(60)
            )
            .scalars()
            .all()
        )

    context = ai_service.build_project_context(project, tasks)
    history_rows = (
        db.execute(
            select(AIMessage)
            .where(AIMessage.conversation_id == conversation.id)
            .order_by(AIMessage.created_at)
        )
        .scalars()
        .all()
    )
    history = [{"role": row.role, "content": row.content} for row in history_rows]
    model = _model_for_org(ctx)

    try:
        answer = await ai_service.chat(history, context, model=model)
    except ai_service.AIServiceError as exc:
        db.rollback()
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    assistant_message = AIMessage(
        conversation_id=conversation.id, role="assistant", content=answer
    )
    db.add(assistant_message)
    conversation.updated_at = utcnow()
    log_from_ctx(db, ctx, "ai.chat", "conversation", conversation.id)
    db.commit()
    db.refresh(assistant_message)

    return ChatResponse(
        conversation_id=conversation.id,
        model=model,
        message=AIMessageOut(
            id=assistant_message.id,
            role=assistant_message.role,
            content=assistant_message.content,
            created_at=assistant_message.created_at,
        ),
    )


@router.get("/conversations", response_model=list[ConversationOut])
def list_conversations(
    ctx: OrgContext = Depends(get_org_context), db: Session = Depends(get_db)
) -> list[ConversationOut]:
    conversations = (
        db.execute(
            select(AIConversation)
            .where(
                AIConversation.organization_id == ctx.organization_id,
                AIConversation.user_id == ctx.user_id,
            )
            .order_by(AIConversation.updated_at.desc())
            .limit(100)
        )
        .scalars()
        .all()
    )
    result: list[ConversationOut] = []
    for conversation in conversations:
        count = db.scalar(
            select(func.count(AIMessage.id)).where(
                AIMessage.conversation_id == conversation.id
            )
        )
        last = db.execute(
            select(AIMessage)
            .where(AIMessage.conversation_id == conversation.id)
            .order_by(AIMessage.created_at.desc())
            .limit(1)
        ).scalar_one_or_none()
        result.append(
            ConversationOut(
                id=conversation.id,
                title=conversation.title,
                project_id=conversation.project_id,
                last_message=last.content[:160] if last else None,
                message_count=count or 0,
                created_at=conversation.created_at,
                updated_at=conversation.updated_at,
            )
        )
    return result


def _get_conversation(db: Session, ctx: OrgContext, conversation_id: str) -> AIConversation:
    conversation = db.get(AIConversation, conversation_id)
    if (
        conversation is None
        or conversation.organization_id != ctx.organization_id
        or conversation.user_id != ctx.user_id
    ):
        raise HTTPException(status_code=404, detail="Диалог не найден")
    return conversation


@router.get("/conversations/{conversation_id}", response_model=ConversationDetail)
def get_conversation(
    conversation_id: str,
    ctx: OrgContext = Depends(get_org_context),
    db: Session = Depends(get_db),
) -> ConversationDetail:
    conversation = _get_conversation(db, ctx, conversation_id)
    messages = (
        db.execute(
            select(AIMessage)
            .where(AIMessage.conversation_id == conversation.id)
            .order_by(AIMessage.created_at)
        )
        .scalars()
        .all()
    )
    return ConversationDetail(
        id=conversation.id,
        title=conversation.title,
        project_id=conversation.project_id,
        last_message=messages[-1].content[:160] if messages else None,
        message_count=len(messages),
        created_at=conversation.created_at,
        updated_at=conversation.updated_at,
        messages=[
            AIMessageOut(id=item.id, role=item.role, content=item.content, created_at=item.created_at)
            for item in messages
        ],
    )


@router.delete("/conversations/{conversation_id}", response_model=dict)
def delete_conversation(
    conversation_id: str,
    ctx: OrgContext = Depends(get_org_context),
    db: Session = Depends(get_db),
) -> dict:
    conversation = _get_conversation(db, ctx, conversation_id)
    db.delete(conversation)
    db.commit()
    return {"message": "Диалог удалён"}


@router.post("/project-plan", response_model=ProjectPlanOut)
async def project_plan(
    payload: PlanRequest,
    ctx: OrgContext = Depends(get_org_context),
    db: Session = Depends(get_db),
) -> ProjectPlanOut:
    require_min_role(ctx, Role.MANAGER)
    model = _model_for_org(ctx)
    try:
        plan = await ai_service.generate_plan(
            payload.description,
            payload.start_date or date.today(),
            payload.duration_days,
            model=model,
        )
    except ai_service.AIServiceError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    log_from_ctx(db, ctx, "ai.plan_generated", "organization", ctx.organization_id)
    db.commit()
    return plan


def _review_out(review: AIProjectReview) -> ProjectReviewOut:
    return ProjectReviewOut(
        id=review.id,
        project_id=review.project_id,
        model=review.model,
        created_at=review.created_at,
        **(review.payload or {}),
    )


@router.get("/projects/{project_id}/reviews", response_model=list[ProjectReviewOut])
def list_project_reviews(
    project_id: str,
    ctx: OrgContext = Depends(get_org_context),
    db: Session = Depends(get_db),
) -> list[ProjectReviewOut]:
    get_project_for_read(db, ctx, project_id)
    reviews = (
        db.execute(
            select(AIProjectReview)
            .where(
                AIProjectReview.organization_id == ctx.organization_id,
                AIProjectReview.project_id == project_id,
            )
            .order_by(AIProjectReview.created_at.desc())
            .limit(20)
        )
        .scalars()
        .all()
    )
    return [_review_out(review) for review in reviews]


@router.post(
    "/projects/{project_id}/reviews",
    response_model=ProjectReviewOut,
    status_code=201,
)
async def create_project_review(
    project_id: str,
    ctx: OrgContext = Depends(get_org_context),
    db: Session = Depends(get_db),
) -> ProjectReviewOut:
    require_min_role(ctx, Role.MANAGER)
    project = get_project_for_read(db, ctx, project_id)
    tasks = (
        db.execute(
            select(Task)
            .where(Task.project_id == project.id)
            .order_by(Task.position, Task.created_at)
        )
        .scalars()
        .all()
    )
    settings = get_settings()
    model = "mock" if settings.ai_mock else _model_for_org(ctx)
    try:
        payload = await ai_service.generate_project_review(project, list(tasks), model=model)
    except ai_service.AIServiceError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    display_model = f"{model} (fallback)" if payload.fallback else model
    review = AIProjectReview(
        organization_id=ctx.organization_id,
        project_id=project.id,
        user_id=ctx.user_id,
        model=display_model,
        health=payload.health,
        score=payload.score,
        summary=payload.summary,
        payload=payload.model_dump(mode="json"),
    )
    db.add(review)
    log_from_ctx(
        db,
        ctx,
        "ai.review_generated",
        "project",
        project.id,
        {"health": payload.health, "score": payload.score},
    )
    db.commit()
    db.refresh(review)
    return _review_out(review)
