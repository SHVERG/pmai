"""Расчёт диаграммы Ганта и критического пути (метод CPM).

Критический путь рассчитывается по этапам верхнего уровня: подзадачи
отображаются на диаграмме, но не участвуют в расчёте, чтобы не дублировать
длительность родительских работ.
"""

from __future__ import annotations

from datetime import date, timedelta

from app.models import Project, Task
from app.schemas.project import GanttOut, GanttTaskOut
from app.services.serializers import user_out


def _task_dates(task: Task) -> tuple[date | None, date | None]:
    start, end = task.start_date, task.end_date
    if start is None and task.children:
        child_starts = [child.start_date for child in task.children if child.start_date]
        start = min(child_starts) if child_starts else None
    if end is None and task.children:
        child_ends = [child.end_date for child in task.children if child.end_date]
        end = max(child_ends) if child_ends else None
    return start, end


def _duration_days(task: Task, start: date | None, end: date | None) -> int:
    if task.is_milestone:
        return 0
    if start and end:
        return max((end - start).days + 1, 1)
    return 1


def build_gantt(project: Project, tasks: list[Task]) -> GanttOut:
    by_id = {task.id: task for task in tasks}
    top_level = [task for task in tasks if task.parent_id is None]
    candidates = [task for task in top_level if any(_task_dates(task))]
    if not candidates:
        candidates = [
            task for task in tasks if not task.children and any(_task_dates(task))
        ]

    candidate_ids = {task.id for task in candidates}
    dates = {task.id: _task_dates(task) for task in candidates}
    durations = {
        task.id: _duration_days(task, *dates[task.id]) for task in candidates
    }
    predecessors: dict[str, set[str]] = {
        task.id: {
            link.depends_on_task_id
            for link in task.dependencies
            if link.depends_on_task_id in candidate_ids
        }
        for task in candidates
    }
    successors: dict[str, set[str]] = {task.id: set() for task in candidates}
    for task_id, deps in predecessors.items():
        for dep in deps:
            successors.setdefault(dep, set()).add(task_id)

    warning = ""
    order: list[str] = []
    indegree = {task_id: len(deps) for task_id, deps in predecessors.items()}
    queue = sorted(
        [task_id for task_id, degree in indegree.items() if degree == 0],
        key=lambda item: dates[item][0] or date.max,
    )
    while queue:
        current = queue.pop(0)
        order.append(current)
        for successor in sorted(successors.get(current, set())):
            indegree[successor] -= 1
            if indegree[successor] == 0:
                queue.append(successor)
    if len(order) != len(candidates):
        warning = "Обнаружен цикл в зависимостях: критический путь не рассчитан."

    project_start = project.start_date
    dated_starts = [start for start, _ in dates.values() if start]
    dated_ends = [end for _, end in dates.values() if end]
    if dated_starts:
        project_start = min([project_start, *dated_starts]) if project_start else min(dated_starts)
    project_end = project.end_date
    if dated_ends:
        project_end = max([project_end, *dated_ends]) if project_end else max(dated_ends)

    early_start: dict[str, date] = {}
    early_finish: dict[str, date] = {}
    if warning:
        for task_id in candidate_ids:
            start = dates[task_id][0] or project_start
            if start:
                early_start[task_id] = start
                early_finish[task_id] = start + timedelta(days=durations[task_id])
    else:
        for task_id in order:
            start = dates[task_id][0] or project_start
            for dep in predecessors[task_id]:
                dep_finish = early_finish.get(dep)
                if dep_finish:
                    start = max(start, dep_finish + timedelta(days=1)) if start else dep_finish + timedelta(days=1)
            if start is None:
                continue
            early_start[task_id] = start
            early_finish[task_id] = start + timedelta(days=max(durations[task_id] - 1, 0))

    late_start: dict[str, date] = {}
    late_finish: dict[str, date] = {}
    critical_ids: set[str] = set()
    # Горизонт обратного прохода — самый поздний ранний финиш (длина самого
    # длинного пути), а не плановая дата проекта: иначе запас времени проекта
    # «размазывается» по всем задачам и критический путь оказывается пустым.
    horizon = max(early_finish.values()) if early_finish else None
    if not warning and horizon:
        for task_id in reversed(order):
            finish = horizon
            for successor in successors.get(task_id, set()):
                successor_start = late_start.get(successor)
                if successor_start:
                    finish = min(finish, successor_start - timedelta(days=1))
            late_finish[task_id] = finish
            late_start[task_id] = finish - timedelta(days=max(durations[task_id] - 1, 0))
            if task_id in early_start:
                slack = (late_start[task_id] - early_start[task_id]).days
                if slack <= 0:
                    critical_ids.add(task_id)

    critical_ids_sorted = sorted(
        critical_ids,
        key=lambda item: (early_start.get(item, date.max), dates[item][1] or date.max),
    )
    critical_days = 0
    if critical_ids_sorted:
        # Длина критического пути — сумма длительностей его задач.
        critical_days = sum(durations[task_id] for task_id in critical_ids_sorted)

    rows: list[GanttTaskOut] = []
    ordered_top = sorted(
        top_level,
        key=lambda task: (
            dates.get(task.id, (task.start_date, task.end_date))[0] or date.max,
            task.position,
        ),
    )
    for parent in ordered_top:
        start, end = _task_dates(parent)
        rows.append(
            GanttTaskOut(
                id=parent.id,
                parent_id=None,
                title=parent.title,
                status=parent.status,
                priority=parent.priority,
                start_date=start,
                end_date=end,
                duration_days=_duration_days(parent, start, end),
                is_milestone=parent.is_milestone,
                is_critical=parent.id in critical_ids,
                slack_days=(
                    max((late_start[parent.id] - early_start[parent.id]).days, 0)
                    if parent.id in late_start and parent.id in early_start
                    else 0
                ),
                depends_on_ids=[
                    link.depends_on_task_id
                    for link in parent.dependencies
                    if link.depends_on_task_id in by_id
                ],
                assignees=[
                    user for user in (user_out(link.user) for link in parent.assignees) if user
                ],
            )
        )
        for child in sorted(parent.children, key=lambda item: item.position):
            child_start, child_end = _task_dates(child)
            rows.append(
                GanttTaskOut(
                    id=child.id,
                    parent_id=parent.id,
                    title=child.title,
                    status=child.status,
                    priority=child.priority,
                    start_date=child_start,
                    end_date=child_end,
                    duration_days=_duration_days(child, child_start, child_end),
                    is_milestone=child.is_milestone,
                    is_critical=False,
                    slack_days=0,
                    depends_on_ids=[
                        link.depends_on_task_id
                        for link in child.dependencies
                        if link.depends_on_task_id in by_id
                    ],
                    assignees=[
                        user for user in (user_out(link.user) for link in child.assignees) if user
                    ],
                )
            )

    if not warning and not candidates:
        warning = "У задач не заполнены сроки — диаграмма Ганта недоступна."

    return GanttOut(
        project_id=project.id,
        start_date=project_start,
        end_date=project_end,
        tasks=rows,
        critical_path=critical_ids_sorted,
        critical_path_days=critical_days,
        warning=warning,
    )
