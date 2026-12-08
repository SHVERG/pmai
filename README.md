# Project Management AI — прототип

Учебный прототип интеллектуальной платформы управления проектами. Реализован
обязательный контур **P0** (аутентификация, роли, организации, проекты, задачи,
Kanban, PostgreSQL, Docker Compose), **ИИ-чат и генерация плана на локальной
модели через Ollama**, **AI-ревью проекта**, **диаграмма Ганта с критическим
путём** и **воспроизводимая оценка качества ИИ-плана**.

Интерфейс и документация — на русском языке.

---

## 1. Что умеет прототип

### Учётные записи и организации
- Вход по email/паролю; пароли хранятся как **Argon2id**-хэши.
- JWT (HS256, срок жизни 7 дней), `/api/auth/me`, смена ФИО и пароля.
- Восстановление пароля (в dev-режиме токен возвращается в ответе API).
- Организации: создание, переключение, настройки; изоляция данных по организации.
- **Свободной регистрации нет.** Первый администратор создаётся при развёртывании
  (сид или первый вызов `/api/auth/register`, пока в системе нет пользователей).
  Остальные сотрудники попадают в систему только по ссылке-приглашению.
- Приглашения по email: существующий пользователь добавляется сразу, новый получает
  ссылку `/register?invite=<token>` с формой создания учётной записи.

### Роли и права (проверяются на backend)
| Действие | admin | manager | member |
|---|---|---|---|
| Управление организацией, ролями, приглашениями | ✅ | — | — |
| Просмотр журнала действий организации | ✅ | — | — |
| Создание/редактирование/удаление проекта | ✅ | ✅ | — |
| Управление участниками проекта, задачами | ✅ | ✅ | — |
| Изменение статуса назначенной задачи | ✅ | ✅ | ✅ |
| Комментарии и учёт времени | ✅ | ✅ | ✅ |

Все проверки выполняются на сервере (`app/services/permissions.py`), UI лишь
скрывает недоступные действия. Данные чужой организации недоступны даже при
подмене `X-Organization-Id` (проверка членства) — см. тест `test_organization_isolation`.

### Проекты и задачи
- Проект: название, описание, цель, ожидаемые результаты, статус, приоритет,
  категория, сроки, архив, участники.
- Задачи: подзадачи, исполнители, контрольные точки (milestone), зависимости,
  позиция, прогресс; просроченность вычисляется сервером.
- Список задач и **Kanban-доска** с drag&drop между колонками
  (К выполнению → В работе → На проверке → Завершена / Заблокирована).
- Комментарии, учёт времени, история изменений проекта.
- Дашборд: активные проекты, открытые/просроченные задачи, процент выполнения,
  «мои задачи», последние проекты.
- Поиск и фильтры по статусу, приоритету, категории, архиву, исполнителю.
- **Диаграмма Ганта**: таймлайн этапов и задач, зависимости, вехи, текущая дата,
  выделение критического пути. Критический путь рассчитывается на сервере
  методом CPM по этапам верхнего уровня (`services/schedule.py`).

### ИИ-подсистема
- `POST /api/ai/chat` — вопрос по проекту с учётом контекста (проект, задачи,
  исполнители, сроки), история диалогов сохраняется в БД.
- `POST /api/ai/project-plan` — генерация структурированного плана проекта
  (этапы + подзадачи) по текстовому описанию. План **не создаётся автоматически**:
  пользователь проверяет его в диалоге и подтверждает, после чего вызывается
  `POST /api/projects/from-plan`.
- Провайдер — **Ollama** (`/api/chat`), модель настраивается глобально
  (`OLLAMA_MODEL`) или на уровне организации.
- `GET /api/ai/status` — доступность модели.
- `GET/POST /api/ai/projects/{project_id}/reviews` — **AI-ревью проекта**:
  структурированный разбор (здоровье проекта, оценка 0–100, риски, блокеры,
  рекомендации, прогноз срока). Ревью сохраняется в БД и отображается в карточке
  проекта; история разборов доступна на вкладке «AI-ревью».
- Оценка качества ИИ-плана: `backend/scripts/evaluate_plan.py` и набор из 12
  IT-описаний (`backend/evaluation/`), см. раздел 7.
- Отказоустойчивость (NFR-042, AT-16): при недоступной Ollama ИИ-чат возвращает
  явно помеченный демонстрационный ответ, а весь основной функционал продолжает
  работать. Включён `AI_MOCK_FALLBACK=true`.
- Демо-режим `AI_MOCK=true` полностью отключает вызовы Ollama.

---

## 2. Стек

| Слой | Технологии |
|---|---|
| Frontend | React 18, TypeScript, Vite 5, Tailwind CSS 3, shadcn-подобные UI-примитивы, React Router 6, TanStack Query 5, axios, lucide-react, sonner |
| Backend | Python 3.10+, FastAPI, SQLAlchemy 2.0 (sync), Pydantic v2, PyJWT, argon2-cffi |
| БД | PostgreSQL 16 (в Docker) / SQLite (локальный запуск без Docker) |
| ИИ | Ollama, HTTP API `/api/chat`, JSON-режим для планов |
| Инфраструктура | Docker, Docker Compose |

---

## 3. Структура репозитория

```
.
├── backend/
│   ├── app/
│   │   ├── api/            # auth, organizations, projects, tasks, dashboard, ai
│   │   ├── core/           # config, security, enums, deps (JWT + OrgContext)
│   │   ├── db/             # Base, session, init_db
│   │   ├── models/         # SQLAlchemy-модели
│   │   ├── schemas/        # Pydantic-схемы
│   │   ├── services/       # permissions, serializers, audit, ai (Ollama), schedule (CPM)
│   │   ├── seed.py         # демо-данные
│   │   └── main.py         # приложение + отдача собранного SPA
│   ├── tests/              # pytest + FastAPI TestClient
│   ├── scripts/            # evaluate_plan.py — эмпирическая оценка ИИ-плана
│   ├── evaluation/         # датасет и сохранённые результаты оценки
│   ├── requirements.txt
│   └── .env.example
├── frontend/
│   └── src/
│       ├── components/     # AppShell, ui-примитивы, диалоги, Kanban, Gantt, AI-ревью
│       ├── pages/          # Login, Register, Dashboard, Projects, Project, AI, Org, Profile
│       └── lib/            # api-клиент, типы, подписи, утилиты
├── Dockerfile              # multi-stage: сборка SPA + backend
├── docker-compose.yml      # PostgreSQL + приложение
└── README.md
```

---

## 4. Быстрый старт (локально, без Docker)

Нужны Python 3.10+ и Node.js 18+.

### Backend

```powershell
cd backend
python -m venv ..\.venv
..\.venv\Scripts\activate
pip install -r requirements.txt

copy .env.example .env          # при необходимости отредактируйте
$env:PYTHONPATH='.'
python -m app.seed              # создаёт data/app.db и демо-данные
python -m uvicorn app.main:app --reload --port 8000
```

- API: http://127.0.0.1:8000/api
- Swagger: http://127.0.0.1:8000/api/docs

### Frontend

```powershell
cd frontend
npm install
npm run dev                     # http://127.0.0.1:5173, прокси /api → :8000
```

Либо собрать SPA и открыть его прямо с backend (FastAPI отдаёт `frontend/dist`):

```powershell
cd frontend
npm run build
# после этого http://127.0.0.1:8000/ отдаёт интерфейс
```

### Демо-доступ

| Email | Пароль | Роль |
|---|---|---|
| `admin@example.com` | `admin12345` | администратор |
| `manager@example.com` | `manager12345` | руководитель проекта |
| `member@example.com` | `member12345` | участник |

Демо-организация — IT-команда «Вектор»: 3 проекта (веб, мобильная разработка,
DevOps), 20+ задач, подзадачи, зависимости, комментарии, учёт времени.

Пересоздать демонстрационные проекты и диалоги ИИ:

```powershell
cd backend
$env:PYTHONPATH='.'
..\.venv\Scripts\python.exe -m app.seed --reset
```

---

## 5. Запуск через Docker Compose

```bash
docker compose up --build
```

- Интерфейс и API: http://localhost:8000
- PostgreSQL — сервис `db`, данные в томе `postgres_data`.
- При первом старте выполняется идемпотентный сид (`SEED_DEMO_DATA=true`).

Переменные окружения (можно задать в `.env` рядом с `docker-compose.yml`):
`SECRET_KEY`, `AI_MOCK`, `OLLAMA_BASE_URL`, `OLLAMA_MODEL`.

> Docker в среде разработки прототипа не был установлен, поэтому конфигурация
> compose проверена статически, но не запускалась. Локальный запуск на SQLite
> и все автоматические тесты проходят.

---

## 6. Подключение реальной модели Ollama

1. Установите [Ollama](https://ollama.com/) и загрузите модель:
   ```bash
   ollama pull qwen2.5:7b
   ```
   Для русского языка и генерации JSON рекомендуется `qwen2.5:7b`
   (~4,7 ГБ). Вместо неё можно использовать `llama3.2` или другую модель,
   загруженную в Ollama.

   По умолчанию модели хранятся в `%USERPROFILE%\.ollama\models`.
   Чтобы вынести их на другой диск, задайте переменную окружения
   `OLLAMA_MODELS` (например, `D:\ollama\models`) и перезапустите Ollama.
   В данной работе использовалось хранилище
   `D:\Учеба\Магистратура\2 Курс\3 Сем\НИР\ollama\models`.

   Первая загрузка модели может занять 1–2 минуты. Чтобы модель не
   выгружалась из памяти между запросами, задайте `OLLAMA_KEEP_ALIVE`
   (например, `30m`) и перезапустите Ollama.

2. В `backend/.env`:
   ```env
   AI_MOCK=false
   AI_MOCK_FALLBACK=true
   OLLAMA_BASE_URL=http://localhost:11434
   OLLAMA_MODEL=qwen2.5:7b
   OLLAMA_TIMEOUT=300
   ```
3. Перезапустите backend. Статус — на странице «Организация → ИИ» или
   `GET /api/ai/status`.

В Docker на Linux/Windows Ollama на хосте доступна как
`http://host.docker.internal:11434` (значение по умолчанию в compose).

---

## 7. Эмпирическая оценка качества ИИ-плана

Скрипт `backend/scripts/evaluate_plan.py` прогоняет набор из 12 описаний
IT-проектов (`backend/evaluation/plan_cases.json`) через генератор плана и
считает метрики:

- **валидность JSON** — план прошёл валидацию схемой Pydantic;
- **структура** — число этапов верхнего уровня и подзадач;
- **покрытие** — доля ожидаемых работ предметной области, упомянутых в плане;
- **релевантность** — воспроизводимая эвристика
  `0.6 × покрытие + 0.2 × структура + 0.2 × соответствие сроку`;
- **задержка** — время ответа модели;
- **fallback** — подменился ли ответ демонстрационным шаблоном.

Запуск реальной модели и mock-baseline:

```powershell
cd backend
$env:PYTHONPATH='.'
$env:AI_MOCK='false'
..\.venv\Scripts\python.exe scripts\evaluate_plan.py --model qwen2.5:7b `
  --output evaluation\plan_results_qwen25_7b.json
..\.venv\Scripts\python.exe scripts\evaluate_plan.py --mode mock `
  --output evaluation\plan_results_mock.json
```

Результаты сохраняются в `evaluation/plan_results_*.json`; сводные значения и
таблица приведены в отчёте по НИР. Mock-режим используется как детерминированный
baseline: он показывает нижнюю границу качества по покрытию и стоимости, но не
учитывает содержание конкретного описания.

Полученные результаты: `qwen2.5:7b` — 12/12 валидных JSON, в среднем 7,8 этапа,
18,3 подзадачи, покрытие 0,75, релевантность 0,68, задержка 64,7 с; mock —
8,0 этапа, 16,0 подзадач, покрытие 0,86, релевантность 0,72, задержка 0,0 с.
Покрытие считается по точному совпадению основ слов, поэтому синонимичные
формулировки модели получают заниженную оценку; для содержательного сравнения
нужна семантическая метрика или экспертная проверка.

> Вторая локальная модель (`llama3.1:8b`, `qwen2.5:3b`) в ходе работы не
> загрузилась: `ollama pull` завершался ошибкой TLS handshake при обращении к
> CDN. Поэтому сравнение ограничено `qwen2.5:7b` и mock-baseline; это
> ограничение зафиксировано в отчёте.

---

## 8. Тесты

```powershell
cd backend
$env:PYTHONPATH='.'
..\.venv\Scripts\python.exe -m pytest -q
```

Покрыто (10 тестов, изолированная временная SQLite-БД, `AI_MOCK=true`):

- health; закрытая свободная регистрация после создания первого администратора;
- регистрация по приглашению, вход/`me`, неверный пароль, дубликат email;
- полный сценарий проекта: задачи, подзадачи, Kanban-статус, прогресс,
  комментарии, время, дашборд, история;
- изоляция организаций (404 для чужого проекта, 403 при подмене заголовка);
- матрица ролей: запрет создания проекта участником, ограничение прав на задачу,
  защита от удаления последнего администратора;
- приглашение нового пользователя по токену и назначение роли;
- сброс пароля;
- ИИ в mock-режиме: чат, история диалога, генерация плана, создание проекта
  из плана (`/api/projects/from-plan`) и AI-ревью проекта;
- диаграмма Ганта: расчёт CPM, критический путь, корректная обработка
  отсутствующих сроков и циклических зависимостей.

---

## 9. Основные endpoints

| Группа | Методы |
|---|---|
| Auth | `POST /api/auth/register`, `POST /api/auth/login`, `GET/PATCH /api/auth/me`, `POST /api/auth/password-reset/request|confirm` |
| Organizations | `GET/POST /api/organizations`, `GET/PATCH /api/organizations/current`, `GET /members`, `POST /members/invite`, `PATCH/DELETE /members/{user_id}`, `GET/DELETE /invitations…`, `GET/POST/PATCH/DELETE /categories…`, `GET /ai-settings`, `GET /audit` |
| Projects | `GET/POST /api/projects`, `POST /api/projects/from-plan`, `GET/PATCH/DELETE /api/projects/{id}`, `GET /history`, `GET /gantt`, `POST/DELETE /members…` |
| Tasks | `GET/POST /api/projects/{project_id}/tasks`, `GET/PATCH/DELETE /api/tasks/{id}`, `GET/POST /comments`, `DELETE /api/comments/{id}`, `GET/POST /time-entries` |
| Dashboard | `GET /api/dashboard` |
| AI | `GET /api/ai/status`, `POST /api/ai/chat`, `GET/DELETE /api/ai/conversations…`, `POST /api/ai/project-plan`, `GET/POST /api/ai/projects/{project_id}/reviews` |

Контекст организации передаётся заголовком `X-Organization-Id`; JWT — в
`Authorization: Bearer <token>`.

---

## 10. Соответствие требованиям (сокращённо)

| Требование | Реализация |
|---|---|
| FR-001…005 (учётные записи, роли) | `api/auth.py`, `models/user.py`, `services/permissions.py` |
| FR-010…013 (организации, изоляция) | `api/organizations.py`, `core/deps.py` (`OrgContext`) |
| FR-020…027 (проекты, категории, архив) | `api/projects.py`, `models/project.py` |
| FR-030…039 (задачи, Kanban, зависимости, комментарии, время) | `api/tasks.py`, `models/task.py`, `TaskBoard.tsx` |
| FR-050…055 (дашборд, поиск, фильтры) | `api/dashboard.py`, `ProjectsPage.tsx` |
| FR-060…064 (ИИ-чат, контекст, история) | `api/ai.py`, `services/ai.py`, `AiChatPage.tsx` |
| FR-070…076 (ИИ-план, модель организации) | `services/ai.py`, `AiPlanDialog.tsx` |
| AI-ревью проекта (риски, блокеры, прогноз) | `api/ai.py`, `services/ai.py`, `ProjectReviewPanel.tsx` |
| Диаграмма Ганта и критический путь | `services/schedule.py`, `api/projects.py`, `GanttView.tsx` |
| Эмпирическая оценка ИИ-плана | `scripts/evaluate_plan.py`, `evaluation/` |
| NFR-011 (Argon2id), NFR-012 (RBAC на backend) | `core/security.py`, `services/permissions.py` |
| NFR-020…022 (PostgreSQL, Docker) | `docker-compose.yml`, `Dockerfile` |
| NFR-042 / AT-16 (ИИ не ломает основной сценарий) | fallback + изоляция `services/ai.py`, обработка ошибок в API |
| Журналирование действий | `services/audit.py`, `models/audit.py`, вкладка «Журнал действий» |

---

## 11. Ограничения прототипа и направления развития

- **Alembic не подключён**: схема создаётся `Base.metadata.create_all` при старте.
  Для промышленной эксплуатации нужны миграции.
- **Нет потоковой выдачи (streaming)** ответов ИИ и фоновых очередей: вызовы
  синхронные, с таймаутом 300 с; для больших документов потребуется Celery/RQ.
- **RAG, fine-tuning, документы, уведомления** — вне объёма P0
  (этапы P1–P2 спецификации).
- **Сравнение моделей ограничено**: вторая локальная LLM не загрузилась из-за
  TLS-ошибки CDN Ollama, поэтому `qwen2.5:7b` сравнивается с mock-baseline,
  а не с другой моделью.
- Восстановление пароля и приглашения не отправляют email: в `DEV_MODE=true`
  токен возвращается в ответе API (для демонстрации).
- Список задач на экранах < 1280 px отображается компактными карточками,
  таблица появляется на широких экранах.
- Docker-конфигурация не проверена запуском (Docker отсутствовал в среде разработки).

---

## 12. Безопасность

- Пароли — Argon2id (`argon2-cffi`), параметры по умолчанию библиотеки.
- JWT подписывается `SECRET_KEY`; в production обязательно задайте свой секрет.
- Проверка ролей и членства — на каждом запросе, включая проверку принадлежности
  проекта и задачи организации из `X-Organization-Id`.
- CORS ограничен списком `CORS_ORIGINS`.
- SQLAlchemy использует параметризованные запросы; SQL-инъекции не передаются
  через входные данные.
