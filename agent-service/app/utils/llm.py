"""Centralised Gemini LLM factory with cached model instances and rate-limit-only key/model rotation."""

import asyncio
import contextvars
import logging
import threading
from functools import lru_cache
from typing import Optional

from langchain_core.callbacks import BaseCallbackHandler
from langchain_google_genai import ChatGoogleGenerativeAI
from app.config import settings

logger = logging.getLogger(__name__)

# Tracks the current active starting key in the current async context
_current_active_key_var: contextvars.ContextVar[str] = contextvars.ContextVar(
    "current_active_key", default=""
)


def _mask_key(key: str) -> str:
    """Format key for terminal display (previewing start and end)."""
    if not key or len(key) <= 16:
        return key
    return f"{key[:10]}...{key[-6:]}"


def _get_api_keys() -> list[str]:
    keys = [
        k.strip()
        for k in settings.google_api_keys.split(",")
        if k.strip()
    ]
    if not keys and settings.google_api_key != "not-set":
        keys = [settings.google_api_key.strip()]
    if not keys:
        raise RuntimeError("No Google API keys configured.")
    return keys


def _get_model_names() -> list[str]:
    return list(dict.fromkeys([
        settings.gemini_model,
        *settings.gemini_fallback_models,
    ]))


class RotationManager:
    """Sticky key and model manager.

    Maintains the current active API key and model across requests.
    Only advances to the next key when a rate limit (429 / RESOURCE_EXHAUSTED) occurs.
    When the last key (N/N) is exhausted on a model, it switches to the next model
    and restarts with the first key (1/N).
    """

    def __init__(self):
        self._lock = threading.Lock()
        self._key_index = 0
        self._model_index = 0

    def get_current(self, keys: list[str], models: list[str]) -> tuple[str, str, int, int]:
        with self._lock:
            k_idx = self._key_index % len(keys)
            m_idx = self._model_index % len(models)
            return keys[k_idx], models[m_idx], k_idx, m_idx

    def rotate_on_rate_limit(
        self,
        keys: list[str],
        models: list[str],
        failed_key: Optional[str] = None,
        failed_model: Optional[str] = None,
    ) -> tuple[str, str, int, int]:
        with self._lock:
            current_k = keys[self._key_index % len(keys)]
            current_m = models[self._model_index % len(models)]

            # Prevent double-skipping if multiple concurrent coroutines fail on the same key
            if failed_key and current_k != failed_key:
                return current_k, current_m, self._key_index, self._model_index

            if self._key_index + 1 < len(keys):
                self._key_index += 1
                new_k = keys[self._key_index]
                new_m = models[self._model_index % len(models)]
                logger.warning(
                    "⚠️ [LLM Rotation] Rate limit on key (%d/%d). "
                    "Switching to next key (%d/%d) (model: %s)",
                    self._key_index,
                    len(keys),
                    self._key_index + 1,
                    len(keys),
                    new_m,
                )
            else:
                # Last key exhausted on current model! Switch to next model and reset to key 1
                old_model = models[self._model_index % len(models)]
                self._key_index = 0
                self._model_index = (self._model_index + 1) % len(models)
                new_k = keys[0]
                new_m = models[self._model_index]
                logger.warning(
                    "🔄 [LLM Rotation] All %d keys exhausted on model '%s'! "
                    "Switching to next model '%s' and restarting with key (1/%d)",
                    len(keys),
                    old_model,
                    new_m,
                    len(keys),
                )

            return keys[self._key_index], models[self._model_index], self._key_index, self._model_index


# Singleton manager
rotation_manager = RotationManager()


def get_current_api_key() -> str:
    """Return the currently active sticky Google API key."""
    keys = _get_api_keys()
    models = _get_model_names()
    return rotation_manager.get_current(keys, models)[0]


def get_current_model_name() -> str:
    """Return the currently active model name."""
    keys = _get_api_keys()
    models = _get_model_names()
    return rotation_manager.get_current(keys, models)[1]


def rotate_on_rate_limit(failed_key: Optional[str] = None, failed_model: Optional[str] = None):
    """Trigger rotation to the next key (or next model if on the last key) on rate limit."""
    keys = _get_api_keys()
    models = _get_model_names()
    return rotation_manager.rotate_on_rate_limit(keys, models, failed_key, failed_model)


def _format_key(key: str) -> str:
    """Format key as an order indicator like (4/18) instead of printing raw secrets."""
    try:
        keys = _get_api_keys()
        if key in keys:
            return f"({keys.index(key) + 1}/{len(keys)})"
    except Exception:
        pass
    return "(1/1)"


class KeyLoggingCallbackHandler(BaseCallbackHandler):
    """Logs LLM key usage, rate limit detection, and rotation transitions in the terminal."""

    def __init__(self, key: str, model_name: str, is_fallback: bool = False):
        super().__init__()
        self.key = key
        self.model_name = model_name
        self._explicit_fallback = is_fallback

    def on_llm_start(self, serialized: dict, prompts: list, **kwargs):
        active_key = _current_active_key_var.get()
        is_fallback = self._explicit_fallback or (bool(active_key) and self.key != active_key)
        key_label = _format_key(self.key)
        if is_fallback:
            logger.info(
                "🔄 [LLM] Rotating to next key: %s (model: %s)",
                key_label,
                self.model_name,
            )
        else:
            logger.info(
                "🔑 [LLM] Using key: %s (model: %s)",
                key_label,
                self.model_name,
            )

    def on_llm_error(self, error: BaseException, **kwargs):
        error_str = str(error)
        key_label = _format_key(self.key)
        is_rate_limit = "429" in error_str or "RESOURCE_EXHAUSTED" in error_str
        if is_rate_limit:
            logger.warning(
                "⚠️ [LLM] Rate limit reached on key: %s (model: %s)! Error: %s",
                key_label,
                self.model_name,
                error_str,
            )
            # Advance active key so future calls immediately use the next key
            rotate_on_rate_limit(failed_key=self.key, failed_model=self.model_name)
        else:
            logger.warning(
                "❌ [LLM] Error on key: %s (model: %s): %s",
                key_label,
                self.model_name,
                error_str,
            )


@lru_cache(maxsize=512)
def _create_model(
        model_name: str,
        api_key: str,
        temperature: float,
):
    """Create and cache an individual Gemini model instance with terminal logging callbacks."""

    handler = KeyLoggingCallbackHandler(
        key=api_key,
        model_name=model_name,
    )

    return ChatGoogleGenerativeAI(
        model=model_name,
        google_api_key=api_key,
        temperature=temperature,
        max_retries=0,
        callbacks=[handler],
    )


def get_resilient_model(temperature: float = 0.1):
    """Build a resilient model instance with fallback chain starting from the active sticky key/model.

    Priority:
    1. Active sticky key with active model (does NOT rotate on 200 OK).
    2. Remaining keys on active model if current key hits rate limit.
    3. Next fallback model (starting with key 1) if all keys on active model are exhausted.
    """

    keys = _get_api_keys()
    model_names = _get_model_names()

    curr_key, curr_model, k_idx, m_idx = rotation_manager.get_current(keys, model_names)
    _current_active_key_var.set(curr_key)

    primary = _create_model(
        model_name=curr_model,
        api_key=curr_key,
        temperature=temperature,
    )

    fallbacks = []

    # 1. Remaining keys for the current model
    for next_k in keys[k_idx + 1:]:
        fallbacks.append(
            _create_model(
                model_name=curr_model,
                api_key=next_k,
                temperature=temperature,
            )
        )

    # 2. Next fallback model starting over at key 1
    if len(model_names) > 1:
        next_model = model_names[(m_idx + 1) % len(model_names)]
        fallback_keys = keys[:min(len(keys), 2)]
        for next_k in fallback_keys:
            fallbacks.append(
                _create_model(
                    model_name=next_model,
                    api_key=next_k,
                    temperature=temperature,
                )
            )

    if not fallbacks:
        return primary

    return primary.with_fallbacks(fallbacks)


async def warmup_models(temperature: float = 0.1):
    """Pre-warm cached model instances in the background during server startup."""
    def _warmup_sync():
        try:
            keys = _get_api_keys()
            model_names = _get_model_names()
            primary_model = model_names[0]
            logger.info("🔥 [LLM Warmup] Pre-warming primary model '%s' for %d keys...", primary_model, len(keys))

            for key in keys:
                _create_model(primary_model, key, temperature)

            fallback_keys = keys[:min(len(keys), 2)]
            for model_name in model_names[1:]:
                for key in fallback_keys:
                    _create_model(model_name, key, temperature)

            logger.info("✅ [LLM Warmup] Model cache pre-warmed successfully.")
        except Exception as e:
            logger.warning("⚠️ [LLM Warmup] Model warmup encountered an issue: %s", e)

    await asyncio.to_thread(_warmup_sync)


