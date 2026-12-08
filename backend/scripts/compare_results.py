"""Сводное сравнение результатов оценки ИИ-плана.

Читает два JSON-файла, сохранённых `evaluate_plan.py`, и печатает
markdown-таблицы для отчёта: по кейсам и сводную по моделям.

Запуск (из каталога backend):
    .venv\\Scripts\\python.exe scripts\\compare_results.py `
        evaluation\\plan_results_qwen25_7b.json `
        evaluation\\plan_results_mock.json
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path


def load(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def main() -> None:
    parser = argparse.ArgumentParser(description="Сравнение результатов оценки ИИ-плана")
    parser.add_argument("primary", type=Path)
    parser.add_argument("baseline", type=Path)
    args = parser.parse_args()

    primary = load(args.primary)
    baseline = load(args.baseline)
    primary_by_id = {item["id"]: item for item in primary["results"]}

    print("\n| Проект | JSON | Этапы | Подзадачи | Покрытие | Релевантность | Время, с |")
    print("|---|---|---|---|---|---|---|")
    for item in primary["results"]:
        print(
            f"| {item['title']} | {'да' if item['json_valid'] else 'нет'} | "
            f"{item['stages']} | {item['subtasks']} | {item['coverage']:.2f} | "
            f"{item['relevance']:.2f} | {item['latency_s']:.1f} |"
        )

    print("\n| Модель | Валидных JSON | Этапы | Подзадачи | Покрытие | Релевантность | Время, с |")
    print("|---|---|---|---|---|---|---|")
    for payload in (primary, baseline):
        summary = payload["summary"]
        print(
            f"| {payload['model']} | {summary['json_valid']}/{summary['cases']} | "
            f"{summary['avg_stages']:.1f} | {summary['avg_subtasks']:.1f} | "
            f"{summary['avg_coverage']:.2f} | {summary['avg_relevance']:.2f} | "
            f"{summary['avg_latency_s']:.1f} |"
        )

    # Дополнительно проверяем, что наборы кейсов совпадают.
    missing = set(primary_by_id) - {item["id"] for item in baseline["results"]}
    if missing:
        print(f"\nВ baseline отсутствуют кейсы: {', '.join(sorted(missing))}")


if __name__ == "__main__":
    main()
