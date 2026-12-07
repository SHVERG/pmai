"""Интеграция с локальной LLM через Ollama.

Модуль изолирован от бизнес-логики: при недоступности ИИ основные функции
управления проектами продолжают работать (NFR-042, AT-16).
"""

import json
import re
from datetime import date, timedelta
from typing import Any

import httpx
from pydantic import ValidationError

from app.core.config import get_settings
from app.core.enums import Priority
from app.models import Project, Task
from app.schemas.ai import ProjectPlanOut
from app.schemas.project import PlanTaskIn


class AIServiceError(Exception):
    """Ошибка ИИ-подсистемы (недоступность, некорректный ответ модели)."""


SYSTEM_PROMPT = (
    "Ты — ИИ-помощник в системе управления проектами «Project Management AI». "
    "Ты помогаешь руководителям и участникам проектов планировать работы, оценивать сроки, "
    "выявлять риски и анализировать состояние проектов. "
    "Отвечай на русском языке, структурированно и по делу. "
    "Опирайся только на предоставленный контекст проекта и общие профессиональные знания. "
    "Если данных не хватает — прямо скажи об этом. "
    "Не утверждай, что уже изменил проект, задачу или сроки: ты можешь только предлагать изменения, "
    "которые пользователь подтвердит отдельно."
)

PRIORITY_ALIASES = {
    "низкий": Priority.LOW.value,
    "средний": Priority.MEDIUM.value,
    "высокий": Priority.HIGH.value,
    "критический": Priority.CRITICAL.value,
    "low": Priority.LOW.value,
    "medium": Priority.MEDIUM.value,
    "high": Priority.HIGH.value,
    "critical": Priority.CRITICAL.value,
}


def _model() -> str:
    return get_settings().ollama_model


async def check_status() -> tuple[bool, str]:
    settings = get_settings()
    if settings.ai_mock:
        return True, "Демонстрационный режим ИИ (AI_MOCK=true)"
    try:
        async with httpx.AsyncClient(timeout=4.0) as client:
            response = await client.get(f"{settings.ollama_base_url.rstrip('/')}/api/tags")
            response.raise_for_status()
        return True, "Ollama доступна"
    except Exception as exc:  # noqa: BLE001
        return False, f"Ollama недоступна: {exc.__class__.__name__}"


async def _ollama_chat(
    messages: list[dict[str, str]], *, json_mode: bool = False, model: str | None = None
) -> str:
    settings = get_settings()
    selected_model = model or _model()
    payload: dict[str, Any] = {
        "model": selected_model,
        "messages": messages,
        "stream": False,
        "options": {"temperature": 0.2},
    }
    if json_mode:
        payload["format"] = "json"

    url = f"{settings.ollama_base_url.rstrip('/')}/api/chat"
    try:
        async with httpx.AsyncClient(timeout=settings.ollama_timeout) as client:
            response = await client.post(url, json=payload)
            response.raise_for_status()
            data = response.json()
    except httpx.HTTPError as exc:
        raise AIServiceError(
            "Не удалось получить ответ от Ollama. Проверьте, что сервис запущен "
            f"по адресу {settings.ollama_base_url} и модель «{selected_model}» загружена."
        ) from exc

    content = (data.get("message") or {}).get("content", "")
    if not content.strip():
        raise AIServiceError("Модель вернула пустой ответ")
    return content.strip()


def build_project_context(project: Project | None, tasks: list[Task] | None = None) -> str:
    if project is None:
        return "Контекст проекта не выбран. Пользователь задаёт общий вопрос."

    lines = [
        "Контекст проекта:",
        f"- Название: {project.name}",
        f"- Статус: {project.status}",
        f"- Приоритет: {project.priority}",
        f"- Цель: {project.goal or 'не указана'}",
        f"- Описание: {project.description or 'не указано'}",
        f"- Ожидаемые результаты: {project.expected_results or 'не указаны'}",
        f"- Сроки: {project.start_date or '?'} — {project.end_date or '?'}",
    ]
    if tasks:
        lines.append("- Задачи (до 60):")
        for task in tasks[:60]:
            assignees = ", ".join(link.user.full_name for link in task.assignees if link.user)
            lines.append(
                f"  • [{task.status}] {task.title}; срок: {task.end_date or '—'}; "
                f"приоритет: {task.priority}; исполнители: {assignees or 'не назначены'}"
            )
    else:
        lines.append("- Задачи отсутствуют.")
    return "\n".join(lines)


MOCK_CHAT_REPLY = (
    "Демонстрационный ответ ИИ. Проанализировав контекст, рекомендую:\n"
    "1. Уточнить контрольные точки и зависимости между задачами.\n"
    "2. Проверить загрузку исполнителей на критическом пути.\n"
    "3. Зафиксировать риски и ответственных за их снижение.\n\n"
    "Подключите Ollama и отключите AI_MOCK, чтобы получать ответы реальной модели."
)


async def chat(
    history: list[dict[str, str]],
    context: str,
    model: str | None = None,
) -> str:
    settings = get_settings()
    if settings.ai_mock:
        return MOCK_CHAT_REPLY

    messages = [{"role": "system", "content": SYSTEM_PROMPT}]
    messages.append({"role": "system", "content": context})
    messages.extend(history[-20:])
    try:
        return await _ollama_chat(messages, model=model)
    except AIServiceError:
        if not settings.ai_mock_fallback:
            raise
        return (
            "Ollama недоступна, поэтому показан демонстрационный ответ.\n\n"
            f"{MOCK_CHAT_REPLY}"
        )


def _extract_json(text: str) -> dict[str, Any]:
    cleaned = text.strip()
    cleaned = re.sub(r"^```(?:json)?", "", cleaned).strip()
    cleaned = re.sub(r"```$", "", cleaned).strip()
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start == -1 or end == -1 or end <= start:
        raise AIServiceError("Модель вернула ответ без JSON-объекта")
    try:
        return json.loads(cleaned[start : end + 1])
    except json.JSONDecodeError as exc:
        raise AIServiceError("Не удалось разобрать JSON, полученный от модели") from exc


def _normalize_task(raw: dict[str, Any]) -> dict[str, Any]:
    title = str(raw.get("title") or raw.get("name") or "Задача без названия").strip()[:255]
    try:
        duration = int(raw.get("duration_days") or raw.get("duration") or 1)
    except (TypeError, ValueError):
        duration = 1
    duration = max(1, min(duration, 365))
    priority = str(raw.get("priority") or "medium").strip().lower()
    priority = PRIORITY_ALIASES.get(priority, priority)
    if priority not in {p.value for p in Priority}:
        priority = Priority.MEDIUM.value

    subtasks = []
    for child in raw.get("subtasks") or []:
        if isinstance(child, dict):
            subtasks.append(_normalize_task(child))

    return {
        "title": title,
        "description": str(raw.get("description") or "").strip(),
        "duration_days": duration,
        "priority": priority,
        "subtasks": subtasks,
    }


def _mock_plan(description: str, start: date, duration_days: int | None) -> ProjectPlanOut:
    total = duration_days or 240
    end = start + timedelta(days=total)
    tasks = [
        ("Аналитика и сбор требований", 20, [("Интервью с заказчиком", 7), ("Согласование объёма работ", 5)]),
        ("Проектирование архитектуры и интерфейса", 20, [("Прототипы экранов", 8), ("Схема данных и API", 7)]),
        ("Настройка инфраструктуры и CI/CD", 15, [("Репозитории и окружения", 5), ("Пайплайн сборки и тестов", 7)]),
        ("Разработка backend", 45, [("Модель данных и API", 20), ("Аутентификация и роли", 10)]),
        ("Разработка клиентского приложения", 40, [("Основные экраны", 20), ("Интеграция с API", 12)]),
        ("Тестирование и стабилизация", 25, [("Функциональные тесты", 10), ("Исправление дефектов", 10)]),
        ("Релиз и развёртывание", 10, [("Подготовка к релизу", 5), ("Выкладка в продуктив", 3)]),
        ("Передача поддержке", 10, [("Документация", 4), ("Обучение команды", 4)]),
    ]
    plan_tasks = [
        PlanTaskIn(
            title=title,
            description="",
            duration_days=duration,
            priority=Priority.MEDIUM,
            subtasks=[
                PlanTaskIn(title=sub_title, duration_days=sub_duration)
                for sub_title, sub_duration in subtasks
            ],
        )
        for title, duration, subtasks in tasks
    ]
    short = " ".join(description.split())
    name = (short[:77] + "…") if len(short) > 80 else short
    return ProjectPlanOut(
        name=name or "Новый проект по описанию",
        description=description,
        goal=description,
        expected_results="Завершённый проект в установленные сроки",
        priority=Priority.MEDIUM,
        start_date=start,
        end_date=end,
        tasks=plan_tasks,
        model="mock",
        notice="Использован демонстрационный план. Проверьте и скорректируйте его перед созданием проекта.",
    )


async def _generate_plan_with_ollama(
    description: str,
    start: date,
    duration_days: int | None,
    model: str | None = None,
) -> ProjectPlanOut:
    duration_hint = (
        f"Ориентировочная длительность проекта: {duration_days} дней."
        if duration_days
        else "Длительность проекта не задана — оцени её самостоятельно."
    )
    prompt = f"""Составь предварительный план проекта по описанию.

Описание проекта:
{description}

Дата старта: {start.isoformat()}. {duration_hint}

Верни СТРОГО один JSON-объект без markdown, комментариев и пояснений, в формате:
{{
  "name": "краткое название проекта",
  "description": "описание проекта",
  "goal": "цель проекта",
  "expected_results": "ожидаемые результаты",
  "priority": "low | medium | high | critical",
  "tasks": [
    {{
      "title": "название этапа или задачи",
      "description": "что нужно сделать",
      "duration_days": 10,
      "priority": "low | medium | high | critical",
      "subtasks": [
        {{"title": "подзадача", "description": "", "duration_days": 3, "priority": "medium", "subtasks": []}}
      ]
    }}
  ]
}}

Требования:
- от 5 до 10 этапов верхнего уровня;
- у каждого этапа 1–4 подзадачи;
- duration_days — целое число дней;
- используй только значения priority: low, medium, high, critical;
- план должен соответствовать предметной области из описания;
- не добавляй поля, которых нет в схеме."""

    messages = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": prompt},
    ]
    content = await _ollama_chat(messages, json_mode=True, model=model)
    data = _extract_json(content)

    raw_tasks = data.get("tasks") or []
    if not isinstance(raw_tasks, list):
        raise AIServiceError("Модель вернула задачи в неожиданном формате")

    normalized = {
        "name": str(data.get("name") or "Новый проект")[:255],
        "description": str(data.get("description") or description),
        "goal": str(data.get("goal") or ""),
        "expected_results": str(data.get("expected_results") or ""),
        "priority": PRIORITY_ALIASES.get(str(data.get("priority", "medium")).lower(), "medium"),
        "start_date": start,
        "end_date": start + timedelta(days=duration_days) if duration_days else None,
        "tasks": [_normalize_task(task) for task in raw_tasks if isinstance(task, dict)],
        "model": model or _model(),
        "notice": "План сформирован ИИ и требует проверки перед созданием проекта.",
    }

    try:
        plan = ProjectPlanOut.model_validate(normalized)
    except ValidationError as exc:
        raise AIServiceError("Модель вернула план, не соответствующий схеме") from exc

    if not plan.tasks:
        raise AIServiceError("Модель не предложила ни одной задачи")
    return plan


async def generate_plan(
    description: str,
    start_date: date | None,
    duration_days: int | None,
    model: str | None = None,
) -> ProjectPlanOut:
    start = start_date or date.today()
    settings = get_settings()

    if settings.ai_mock:
        return _mock_plan(description, start, duration_days)

    try:
        return await _generate_plan_with_ollama(description, start, duration_days, model=model)
    except AIServiceError:
        if not settings.ai_mock_fallback:
            raise
        plan = _mock_plan(description, start, duration_days)
        plan.notice = (
            "Ollama недоступна, поэтому использован демонстрационный план. "
            + plan.notice
        )
        return plan




