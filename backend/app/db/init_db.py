from app.db.base import Base
from app.db.session import engine
from app import models  # noqa: F401  (регистрация моделей в metadata)


def init_db() -> None:
    Base.metadata.create_all(bind=engine)
