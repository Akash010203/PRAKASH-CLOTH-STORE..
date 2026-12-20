import os
from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, declarative_base

load_dotenv()

raw_url = (os.getenv("SUPABASE_DB_URL") or "").strip() or (os.getenv("DATABASE_URL") or "").strip()
if not raw_url or "[YOUR_PASSWORD]" in raw_url:
    raw_url = "sqlite:///./prakash_store.db"

if raw_url.startswith("postgres://"):
    DATABASE_URL = raw_url.replace("postgres://", "postgresql+psycopg2://", 1)
elif raw_url.startswith("postgresql://"):
    DATABASE_URL = raw_url.replace("postgresql://", "postgresql+psycopg2://", 1)
else:
    DATABASE_URL = raw_url

if DATABASE_URL.startswith("sqlite"):
    DB_BACKEND = "sqlite"
    engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
else:
    DB_BACKEND = "supabase_postgres" if "supabase" in DATABASE_URL.lower() else "postgres"
    connect_args = {}
    if "sslmode=" not in DATABASE_URL:
        connect_args["sslmode"] = "require"
    engine = create_engine(
        DATABASE_URL,
        connect_args=connect_args,
        pool_pre_ping=True,
        pool_recycle=300,
    )

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
