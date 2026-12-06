from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import APIRouter, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from app.api import ai, auth, dashboard, organizations, projects, tasks
from app.core.config import get_settings
from app.db.init_db import init_db

settings = get_settings()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


app = FastAPI(
    title=settings.app_name,
    version="0.1.0",
    description="Прототип ИИ-платформы управления проектами (P0 + ИИ-чат).",
    lifespan=lifespan,
    docs_url="/api/docs",
    redoc_url="/api/redoc",
    openapi_url="/api/openapi.json",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

api = APIRouter(prefix=settings.api_prefix)


@api.get("/health", tags=["system"])
def health() -> dict:
    return {"status": "ok", "app": settings.app_name, "version": "0.1.0"}


api.include_router(auth.router)
api.include_router(organizations.router)
api.include_router(projects.router)
api.include_router(tasks.router)
api.include_router(dashboard.router)
api.include_router(ai.router)
app.include_router(api)


dist_dir = Path(settings.frontend_dist)
index_file = dist_dir / "index.html"

if (dist_dir / "assets").is_dir():
    app.mount("/assets", StaticFiles(directory=dist_dir / "assets"), name="assets")


@app.get("/{full_path:path}", include_in_schema=False)
def spa(full_path: str):
    """Отдача собранного SPA. API-маршруты зарегистрированы выше и имеют приоритет."""
    if full_path.startswith("api/"):
        raise HTTPException(status_code=404, detail="Not found")

    candidate = dist_dir / full_path
    if full_path and candidate.is_file() and dist_dir in candidate.resolve().parents:
        return FileResponse(candidate)

    if index_file.is_file():
        return FileResponse(index_file)

    return JSONResponse(
        {
            "app": settings.app_name,
            "message": "Frontend не собран. Запустите `npm run dev` в каталоге frontend "
            "или `npm run build`, либо откройте /api/docs.",
            "docs": "/api/docs",
        }
    )
