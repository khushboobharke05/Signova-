from __future__ import annotations

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from config import get_settings

settings = get_settings()

db_url = settings.DATABASE_URL
connect_args = {}

# Automatically normalize PostgreSQL URLs for asyncpg (Neon, Render, Supabase)
if db_url.startswith("postgres://"):
    db_url = db_url.replace("postgres://", "postgresql+asyncpg://", 1)
elif db_url.startswith("postgresql://") and not db_url.startswith("postgresql+"):
    db_url = db_url.replace("postgresql://", "postgresql+asyncpg://", 1)

# Handle SSL cleanly for remote PostgreSQL instances (such as Neon)
if "asyncpg" in db_url:
    import re
    if "sslmode=" in db_url:
        db_url = re.sub(r"[?&]sslmode=[^&]+", "", db_url)
        if db_url.endswith("?"):
            db_url = db_url[:-1]
    connect_args = {"ssl": True}

engine = create_async_engine(
    db_url,
    connect_args=connect_args,
    echo=False,
    future=True,
)

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
)


class Base(DeclarativeBase):
    pass


async def get_db() -> AsyncSession:  # type: ignore[override]
    async with AsyncSessionLocal() as session:
        try:
            yield session
        finally:
            await session.close()


async def init_db() -> None:
    """Create all tables on startup and seed demo accounts."""
    async with engine.begin() as conn:
        # Import models so Base knows about them before create_all
        import models  # noqa: F401

        await conn.run_sync(Base.metadata.create_all)

    # Seed default demo users if not present so demo logins get real JWT tokens
    try:
        from auth import hash_password
        from models import User
        from sqlalchemy import select

        async with AsyncSessionLocal() as db:
            demo_accounts = [
                ("priya.sharma@signova.org", "Priya Sharma", "demo1234", "deaf"),
                ("vikram.mehta@signova.org", "Vikram Mehta", "demo1234", "ally"),
                ("ws1@signova.org", "Priya Sharma", "Pass123!", "deaf"),
                ("ws2@signova.org", "Vikram Mehta", "Pass123!", "ally"),
            ]
            for email, name, pwd, role in demo_accounts:
                res = await db.execute(select(User).where(User.email == email))
                existing = res.scalars().first()
                if not existing:
                    u = User(
                        email=email,
                        name=name,
                        hashed_password=hash_password(pwd),
                        role=role,
                    )
                    db.add(u)
            await db.commit()
    except Exception as e:
        # Table might already be partially seeded
        pass
