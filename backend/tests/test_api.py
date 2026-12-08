import uuid

from conftest import (
    API,
    PASSWORD,
    auth,
    create_org,
    invite_user,
    unique_email,
)


def test_health(client):
    response = client.get(f"{API}/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_public_registration_is_closed(client, bootstrap):
    """После создания первого администратора свободная регистрация запрещена."""
    response = client.post(
        f"{API}/auth/register",
        json={
            "email": unique_email("selfmade"),
            "password": PASSWORD,
            "full_name": "Самозванец",
            "organization_name": "Своя организация",
        },
    )
    assert response.status_code == 403
    assert "приглашению" in response.json()["detail"]


def test_register_by_invitation_login_and_me(client, bootstrap):
    admin_token, _ = bootstrap
    org_id = create_org(client, admin_token)
    email = unique_email("auth")

    token = invite_user(client, admin_token, org_id, email, role="manager")
    me = client.get(f"{API}/auth/me", headers=auth(token))
    assert me.status_code == 200
    body = me.json()
    assert body["user"]["email"] == email
    roles = {org["id"]: org["role"] for org in body["organizations"]}
    assert roles[org_id] == "manager"

    login = client.post(f"{API}/auth/login", json={"email": email, "password": PASSWORD})
    assert login.status_code == 200
    assert login.json()["access_token"]

    bad_login = client.post(
        f"{API}/auth/login", json={"email": email, "password": "wrong-pass"}
    )
    assert bad_login.status_code == 401

    duplicate = client.post(
        f"{API}/auth/register",
        json={
            "email": email,
            "password": PASSWORD,
            "full_name": "Дубликат",
            "invite_token": uuid.uuid4().hex,
        },
    )
    assert duplicate.status_code == 409


def test_project_and_task_flow(client, bootstrap):
    admin_token, _ = bootstrap
    org_id = create_org(client, admin_token)
    headers = auth(admin_token, org_id)

    project = client.post(
        f"{API}/projects",
        headers=headers,
        json={
            "name": "Личный кабинет для сети кофеен",
            "description": "Кабинет с заказами, бонусами и историей покупок",
            "goal": "Запустить личный кабинет и снизить нагрузку на поддержку",
            "status": "active",
            "priority": "high",
            "start_date": "2026-01-10",
            "end_date": "2026-09-10",
        },
    )
    assert project.status_code == 201, project.text
    project_id = project.json()["id"]
    assert project.json()["progress"] == 0

    task = client.post(
        f"{API}/projects/{project_id}/tasks",
        headers=headers,
        json={
            "title": "Спроектировать API",
            "description": "Схема данных, эндпоинты заказов и бонусов",
            "status": "in_progress",
            "priority": "high",
            "end_date": "2026-02-01",
            "is_milestone": False,
        },
    )
    assert task.status_code == 201, task.text
    task_id = task.json()["id"]

    subtask = client.post(
        f"{API}/projects/{project_id}/tasks",
        headers=headers,
        json={"title": "Геодезическая разбивка", "parent_id": task_id},
    )
    assert subtask.status_code == 201, subtask.text

    listed = client.get(f"{API}/projects/{project_id}/tasks", headers=headers)
    assert listed.status_code == 200
    assert len(listed.json()) == 2

    updated = client.patch(f"{API}/tasks/{task_id}", headers=headers, json={"status": "done"})
    assert updated.status_code == 200
    assert updated.json()["status"] == "done"
    assert updated.json()["subtask_count"] == 1

    project_after = client.get(f"{API}/projects/{project_id}", headers=headers).json()
    assert project_after["done_count"] == 1
    assert project_after["progress"] == 50

    comment = client.post(
        f"{API}/tasks/{task_id}/comments", headers=headers, json={"content": "Готово"}
    )
    assert comment.status_code == 201

    time_entry = client.post(
        f"{API}/tasks/{task_id}/time-entries", headers=headers, json={"minutes": 90}
    )
    assert time_entry.status_code == 201

    dashboard = client.get(f"{API}/dashboard", headers=headers)
    assert dashboard.status_code == 200
    assert dashboard.json()["total_projects"] == 1
    assert dashboard.json()["done_tasks"] == 1

    history = client.get(f"{API}/projects/{project_id}/history", headers=headers)
    assert history.status_code == 200
    assert any(item["entity_type"] == "task" for item in history.json())


def test_organization_isolation(client, bootstrap):
    admin_token, _ = bootstrap
    org_a = create_org(client, admin_token)
    project = client.post(
        f"{API}/projects", headers=auth(admin_token, org_a), json={"name": "Секретный проект"}
    ).json()

    org_b = create_org(client, admin_token)
    member_b = invite_user(client, admin_token, org_b, unique_email("beta"))

    response = client.get(f"{API}/projects/{project['id']}", headers=auth(member_b, org_b))
    assert response.status_code == 404

    forged = client.get(f"{API}/projects/{project['id']}", headers=auth(member_b, org_a))
    assert forged.status_code == 403


def test_roles_and_member_restrictions(client, bootstrap):
    admin_token, _ = bootstrap
    org_id = create_org(client, admin_token)
    member_email = unique_email("member")
    member_token = invite_user(client, admin_token, org_id, member_email, role="member")

    members = client.get(
        f"{API}/organizations/current/members", headers=auth(admin_token, org_id)
    )
    assert members.status_code == 200
    assert len(members.json()) == 2

    member_id = client.get(f"{API}/auth/me", headers=auth(member_token)).json()["user"]["id"]

    # Участник не может создавать проекты и приглашать людей
    denied = client.post(
        f"{API}/projects", headers=auth(member_token, org_id), json={"name": "Нельзя"}
    )
    assert denied.status_code == 403
    denied_invite = client.post(
        f"{API}/organizations/current/members/invite",
        headers=auth(member_token, org_id),
        json={"email": unique_email("nobody"), "role": "member"},
    )
    assert denied_invite.status_code == 403

    # Проект, в котором участник не состоит, ему не виден
    project = client.post(
        f"{API}/projects", headers=auth(admin_token, org_id), json={"name": "Проект админа"}
    ).json()
    hidden = client.get(f"{API}/projects/{project['id']}", headers=auth(member_token, org_id))
    assert hidden.status_code == 403

    # Добавляем участника в проект и назначаем задачу
    client.post(
        f"{API}/projects/{project['id']}/members",
        headers=auth(admin_token, org_id),
        json={"user_id": member_id},
    )
    task = client.post(
        f"{API}/projects/{project['id']}/tasks",
        headers=auth(admin_token, org_id),
        json={"title": "Задача участника", "assignee_ids": [member_id]},
    )
    assert task.status_code == 201, task.text

    # Участник может менять статус, но не название
    ok = client.patch(
        f"{API}/tasks/{task.json()['id']}",
        headers=auth(member_token, org_id),
        json={"status": "in_progress"},
    )
    assert ok.status_code == 200

    forbidden = client.patch(
        f"{API}/tasks/{task.json()['id']}",
        headers=auth(member_token, org_id),
        json={"title": "Новое название"},
    )
    assert forbidden.status_code == 403

    # Участник не может запускать AI-ревью проекта
    denied_review = client.post(
        f"{API}/ai/projects/{project['id']}/reviews",
        headers=auth(member_token, org_id),
    )
    assert denied_review.status_code == 403

    # Администратор не может удалить сам себя / последнего администратора
    admin_id = client.get(f"{API}/auth/me", headers=auth(admin_token)).json()["user"]["id"]
    self_remove = client.delete(
        f"{API}/organizations/current/members/{admin_id}", headers=auth(admin_token, org_id)
    )
    assert self_remove.status_code == 400


def test_invitation_for_new_user(client, bootstrap):
    admin_token, _ = bootstrap
    org_id = create_org(client, admin_token)
    email = unique_email("invited")

    invite = client.post(
        f"{API}/organizations/current/members/invite",
        headers=auth(admin_token, org_id),
        json={"email": email, "role": "manager"},
    )
    assert invite.status_code == 200
    body = invite.json()
    assert body["status"] == "invited"
    token = body["invite_token"]

    response = client.post(
        f"{API}/auth/register",
        json={
            "email": email,
            "password": PASSWORD,
            "full_name": "Приглашённый",
            "invite_token": token,
        },
    )
    assert response.status_code == 201, response.text
    invited_token = response.json()["access_token"]

    me = client.get(f"{API}/auth/me", headers=auth(invited_token)).json()
    roles = {org["id"]: org["role"] for org in me["organizations"]}
    assert roles[org_id] == "manager"

    # Повторное использование приглашения запрещено
    reused = client.post(
        f"{API}/auth/register",
        json={
            "email": unique_email("reuse"),
            "password": PASSWORD,
            "full_name": "Ещё один",
            "invite_token": token,
        },
    )
    assert reused.status_code == 400


def test_password_reset(client, bootstrap):
    admin_token, _ = bootstrap
    org_id = create_org(client, admin_token)
    email = unique_email("reset")
    invite_user(client, admin_token, org_id, email)

    request = client.post(f"{API}/auth/password-reset/request", json={"email": email})
    assert request.status_code == 200
    token = request.json()["reset_token"]
    assert token

    confirm = client.post(
        f"{API}/auth/password-reset/confirm",
        json={"token": token, "new_password": "newpassword123"},
    )
    assert confirm.status_code == 200

    old_login = client.post(f"{API}/auth/login", json={"email": email, "password": PASSWORD})
    assert old_login.status_code == 401
    new_login = client.post(
        f"{API}/auth/login", json={"email": email, "password": "newpassword123"}
    )
    assert new_login.status_code == 200


def test_ai_mock_chat_and_plan(client, bootstrap):
    admin_token, _ = bootstrap
    org_id = create_org(client, admin_token)
    manager_token = invite_user(
        client, admin_token, org_id, unique_email("ai"), role="manager"
    )
    headers = auth(manager_token, org_id)

    status = client.get(f"{API}/ai/status", headers=headers)
    assert status.status_code == 200
    assert status.json()["mock"] is True

    chat = client.post(
        f"{API}/ai/chat",
        headers=headers,
        json={"message": "Какие риски есть у проекта?"},
    )
    assert chat.status_code == 200, chat.text
    conversation_id = chat.json()["conversation_id"]
    assert chat.json()["message"]["role"] == "assistant"

    detail = client.get(f"{API}/ai/conversations/{conversation_id}", headers=headers)
    assert detail.status_code == 200
    assert len(detail.json()["messages"]) == 2

    plan_response = client.post(
        f"{API}/ai/project-plan",
        headers=headers,
        json={
            "description": "Разработать личный кабинет для сети кофеен с программой лояльности, срок 8 месяцев",
            "start_date": "2026-01-01",
            "duration_days": 240,
        },
    )
    assert plan_response.status_code == 200, plan_response.text
    plan = plan_response.json()
    assert len(plan["tasks"]) >= 5

    create = client.post(
        f"{API}/projects/from-plan",
        headers=headers,
        json={
            "name": plan["name"],
            "description": plan["description"],
            "goal": plan["goal"],
            "priority": plan["priority"],
            "start_date": plan["start_date"],
            "end_date": plan["end_date"],
            "tasks": plan["tasks"],
        },
    )
    assert create.status_code == 201, create.text
    project_id = create.json()["id"]
    assert create.json()["task_count"] > 0

    tasks = client.get(f"{API}/projects/{project_id}/tasks", headers=headers)
    assert tasks.status_code == 200
    assert len(tasks.json()) > 5

    review = client.post(
        f"{API}/ai/projects/{project_id}/reviews", headers=headers
    )
    assert review.status_code == 201, review.text
    review_body = review.json()
    assert review_body["health"] in {"good", "warning", "critical"}
    assert 0 <= review_body["score"] <= 100
    assert review_body["risks"]
    assert review_body["recommendations"]
    assert review_body["forecast"]["risk_level"] in {"low", "medium", "high", "critical"}

    reviews = client.get(f"{API}/ai/projects/{project_id}/reviews", headers=headers)
    assert reviews.status_code == 200
    assert len(reviews.json()) == 1
    assert reviews.json()[0]["id"] == review_body["id"]


def test_gantt_and_critical_path(client, bootstrap):
    admin_token, _ = bootstrap
    org_id = create_org(client, admin_token)
    headers = auth(admin_token, org_id)

    project = client.post(
        f"{API}/projects",
        headers=headers,
        json={
            "name": "Портал поддержки",
            "start_date": "2026-01-01",
            "end_date": "2026-01-31",
        },
    )
    assert project.status_code == 201, project.text
    project_id = project.json()["id"]

    first = client.post(
        f"{API}/projects/{project_id}/tasks",
        headers=headers,
        json={
            "title": "Аналитика",
            "start_date": "2026-01-01",
            "end_date": "2026-01-10",
        },
    )
    assert first.status_code == 201, first.text
    first_id = first.json()["id"]

    second = client.post(
        f"{API}/projects/{project_id}/tasks",
        headers=headers,
        json={
            "title": "Разработка",
            "start_date": "2026-01-11",
            "end_date": "2026-01-25",
            "depends_on_ids": [first_id],
        },
    )
    assert second.status_code == 201, second.text
    second_id = second.json()["id"]

    gantt = client.get(f"{API}/projects/{project_id}/gantt", headers=headers)
    assert gantt.status_code == 200, gantt.text
    body = gantt.json()
    assert len(body["tasks"]) == 2
    assert set(body["critical_path"]) == {first_id, second_id}
    assert all(task["is_critical"] for task in body["tasks"])
    assert body["critical_path_days"] == 25
    assert body["warning"] == ""
