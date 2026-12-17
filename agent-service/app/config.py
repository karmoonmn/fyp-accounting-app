"""Agent Service Configuration — loads from .env"""

from pathlib import Path
from pydantic import field_validator
from pydantic_settings import BaseSettings
from typing import Optional, Literal

GeminiModel = Literal[
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-3-flash",
    "gemini-3-flash-preview",
    "gemini-2.5-flash-lite",
    "gemini-2.5-flash",
    "gemini-1.5-flash",
    "gemini-1.5-flash-8b",
    "gemini-1.5-pro",
]

class Settings(BaseSettings):
    """Central configuration for the multi-agent financial system."""

    # ── AI / LLM ──────────────────────────────────────────────
    google_api_key: str = "not-set"
    google_api_keys: str = "" # Comma-separated list of keys
    # gemini_model: str = "gemini-2.5-flash"

    gemini_model: GeminiModel = "gemini-2.5-flash-lite"

    # Models attempted when the primary model hits a rate limit
    gemini_fallback_models: list[GeminiModel] = [
        "gemini-3.5-flash-lite",
        "gemini-3.1-flash-lite",
        "gemini-3-flash",
        "gemini-2.5-flash",
        "gemini-1.5-flash",
        "gemini-1.5-pro",
    ]

    # ── Spring Boot Backend ───────────────────────────────────
    spring_boot_base_url: str = "http://localhost:8080"

    # ── ML Forecasting Service ────────────────────────────────
    ml_service_url: str = "http://localhost:8001"

    # ── Agent Service ─────────────────────────────────────────
    agent_port: int = 8002
    enable_pii_masking: bool = True

    @field_validator("spring_boot_base_url", "ml_service_url", mode="before")
    @classmethod
    def _normalize_service_url(cls, v: str) -> str:
        if not isinstance(v, str):
            return v
        url = v.strip().rstrip("/")
        if url and not url.startswith(("http://", "https://")):
            url = f"https://{url}"
        return url

    # ── Persistence / Checkpointing ───────────────────────────
    checkpoint_backend: str = "sqlite"  # "sqlite" or "postgres"
    sqlite_db_path: str = "./checkpoints.db"

    # ── Supabase (optional — for postgres checkpoint backend) ─
    supabase_url: Optional[str] = None
    supabase_service_key: Optional[str] = None

    model_config = {
        "env_file": [
            ".env",
            str(Path(__file__).resolve().parent.parent / ".env"),
        ],
        "env_file_encoding": "utf-8",
        "extra": "ignore",
    }



settings = Settings()

def get_api_key() -> str:
    """Return the currently active Google API key (sticky, only rotates when rate-limited)."""
    try:
        from app.utils.llm import get_current_api_key
        return get_current_api_key()
    except Exception:
        keys = [
            k.strip()
            for k in settings.google_api_keys.split(",")
            if k.strip()
        ]
        if not keys and settings.google_api_key != "not-set":
            keys = [settings.google_api_key.strip()]
        return keys[0] if keys else "not-set"