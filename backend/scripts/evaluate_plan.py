"""Эмпирическая оценка качества ИИ-плана проекта.

Скрипт прогоняет набор IT-описаний через генератор плана и считает метрики:
  * json_valid        — модель вернула план, прошедший валидацию схемы;
  * stages            — число этапов верхнего уровня;
  * subtasks          — число подзадач;
  * coverage          — доля ожидаемых работ, найденных в плане (0..1);
  * relevance         — автоматическая релевантность (0..1), см. ниже;
  * duration_coverage — насколько сумма длительностей покрывает срок проекта;
  * latency_s         — время ответа модели в секундах;
  * fallback          — сработал ли демонстрационный ответ вместо модели.

Автоматическая релевантность — воспроизводимая эвристика, а не замена
экспертной оценке: 0.6 * coverage + 0.2 * structure + 0.2 * duration_fit,
где structure оценивает число этапов (5–10) и наличие подзадач, а
duration_fit — близость суммы длительностей к заданному сроку.

Запуск (из каталога backend):
    $env:PYTHONPATH='.'
    .venv\\Scripts\\python.exe scripts\\evaluate_plan.py --model qwen2.5:7b
    .venv\\Scripts\\python.exe scripts\\evaluate_plan.py --mode mock
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
import time
from datetime import date
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

from app.services import ai as ai_service  # noqa: E402

CASES_PATH = BASE_DIR / "evaluation" / "plan_cases.json"
RESULTS_PATH = BASE_DIR / "evaluation" / "plan_results.json"


def load_cases(limit: int | None = None) -> list[dict]:
    cases = json.loads(CASES_PATH.read_text(encoding="utf-8"))
    return cases[:limit] if limit else cases


def flatten_tasks(tasks) -> list:
    result = []
    for task in tasks:
        result.append(task)
        result.extend(flatten_tasks(task.subtasks))
    return result


def plan_text(plan) -> str:
    parts = [plan.name, plan.description, plan.goal, plan.expected_results]
    for task in flatten_tasks(plan.tasks):
        parts.append(task.title)
        parts.append(task.description)
    return " ".join(parts).lower()


def coverage_score(plan, expected_works: list[str]) -> float:
    if not expected_works:
        return 1.0
    text = plan_text(plan)
    matched = sum(1 for work in expected_works if work.lower() in text)
    return matched / len(expected_works)


def structure_score(stages: int, subtasks: int) -> float:
    stages_ok = 1.0 if 5 <= stages <= 10 else max(0.0, 1 - abs(stages - 7.5) / 7.5)
    subtasks_ok = 1.0 if subtasks >= stages else subtasks / max(stages, 1)
    return round(0.5 * stages_ok + 0.5 * subtasks_ok, 4)


def duration_fit(plan, duration_days: int | None) -> float:
    if not duration_days:
        return 1.0
    total = sum(task.duration_days for task in flatten_tasks(plan.tasks))
    if total <= 0:
        return 0.0
    # Сумма длительностей этапов примерно равна сроку проекта; допускаем
    # двукратное отклонение, дальше оценка линейно падает до нуля.
    ratio = total / duration_days
    return round(max(0.0, 1 - abs(ratio - 1) / 1.0), 4)


async def evaluate_case(case: dict, mode: str, model: str | None) -> dict:
    start_ts = time.perf_counter()
    error = ""
    plan = None
    try:
        if mode == "mock":
            plan = ai_service._mock_plan(
                case["description"],
                date(2026, 1, 12),
                case.get("duration_days"),
            )
        else:
            plan = await ai_service.generate_plan(
                case["description"],
                date(2026, 1, 12),
                case.get("duration_days"),
                model=model,
            )
    except ai_service.AIServiceError as exc:
        error = str(exc)
    latency = round(time.perf_counter() - start_ts, 2)

    if plan is None:
        return {
            "id": case["id"],
            "title": case["title"],
            "json_valid": False,
            "stages": 0,
            "subtasks": 0,
            "coverage": 0.0,
            "relevance": 0.0,
            "duration_fit": 0.0,
            "latency_s": latency,
            "fallback": False,
            "error": error,
        }

    stages = len(plan.tasks)
    subtasks = max(len(flatten_tasks(plan.tasks)) - stages, 0)
    coverage = coverage_score(plan, case.get("expected_works", []))
    structure = structure_score(stages, subtasks)
    fit = duration_fit(plan, case.get("duration_days"))
    relevance = round(0.6 * coverage + 0.2 * structure + 0.2 * fit, 4)
    fallback = mode != "mock" and "демонстрационный" in plan.notice.lower()

    return {
        "id": case["id"],
        "title": case["title"],
        "json_valid": True,
        "stages": stages,
        "subtasks": subtasks,
        "coverage": round(coverage, 4),
        "relevance": relevance,
        "duration_fit": fit,
        "latency_s": latency,
        "fallback": fallback,
        "error": "",
        "plan_name": plan.name,
    }


def summarize(results: list[dict]) -> dict:
    total = len(results)
    valid = [item for item in results if item["json_valid"]]
    return {
        "cases": total,
        "json_valid": len(valid),
        "json_valid_rate": round(len(valid) / total, 4) if total else 0.0,
        "avg_stages": round(sum(item["stages"] for item in valid) / len(valid), 2) if valid else 0.0,
        "avg_subtasks": round(sum(item["subtasks"] for item in valid) / len(valid), 2) if valid else 0.0,
        "avg_coverage": round(sum(item["coverage"] for item in valid) / len(valid), 4) if valid else 0.0,
        "avg_relevance": round(sum(item["relevance"] for item in valid) / len(valid), 4) if valid else 0.0,
        "avg_latency_s": round(sum(item["latency_s"] for item in results) / total, 2) if total else 0.0,
        "fallbacks": sum(1 for item in results if item.get("fallback")),
    }


def print_markdown(results: list[dict], summary: dict) -> None:
    print("\n| Проект | JSON | Этапы | Подзадачи | Покрытие | Релевантность | Время, с |")
    print("|---|---|---|---|---|---|---|")
    for item in results:
        print(
            f"| {item['title']} | {'да' if item['json_valid'] else 'нет'} | "
            f"{item['stages']} | {item['subtasks']} | {item['coverage']:.2f} | "
            f"{item['relevance']:.2f} | {item['latency_s']:.1f} |"
        )
    print(
        f"\nИтого: валидных {summary['json_valid']}/{summary['cases']} "
        f"({summary['json_valid_rate'] * 100:.0f}%), этапов {summary['avg_stages']}, "
        f"подзадач {summary['avg_subtasks']}, покрытие {summary['avg_coverage']:.2f}, "
        f"релевантность {summary['avg_relevance']:.2f}, "
        f"средняя задержка {summary['avg_latency_s']:.1f} с."
    )


async def main() -> None:
    parser = argparse.ArgumentParser(description="Оценка качества ИИ-плана проекта")
    parser.add_argument("--model", default=None, help="Имя модели Ollama")
    parser.add_argument("--mode", choices=["llm", "mock"], default="llm")
    parser.add_argument("--limit", type=int, default=None)
    parser.add_argument("--output", default=str(RESULTS_PATH))
    args = parser.parse_args()

    cases = load_cases(args.limit)
    results = []
    for index, case in enumerate(cases, start=1):
        print(f"[{index}/{len(cases)}] {case['id']}...", flush=True)
        results.append(await evaluate_case(case, args.mode, args.model))

    summary = summarize(results)
    payload = {
        "mode": args.mode,
        "model": args.model or ("mock" if args.mode == "mock" else "default"),
        "summary": summary,
        "results": results,
    }
    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print_markdown(results, summary)
    print(f"\nРезультаты сохранены: {output}")


if __name__ == "__main__":
    asyncio.run(main())
