"""
pipeline/image.py

Generates scene images from prompts using OpenAI image generation.
Supports both standard OpenAI (api.openai.com) and Azure OpenAI automatically —
detected from OPENAI_API_BASE.

Standard OpenAI:
    OPENAI_API_KEY=sk-...
    OPENAI_API_BASE=https://api.openai.com
    OPENAI_MODEL=gpt-image-1

Azure OpenAI:
    OPENAI_API_KEY=<azure key>
    OPENAI_API_BASE=https://your-resource.openai.azure.com
    OPENAI_MODEL=<your deployment name>
    OPENAI_API_VERSION=2024-02-01
"""

from __future__ import annotations

import base64
import json
import logging
import time
import urllib.error
import urllib.request
from pathlib import Path

from config import settings
from pipeline.errors import PermanentError

log = logging.getLogger(__name__)

_STYLE_SUFFIX = (
    "cinematic lighting, high detail, professional photography or digital art, "
    "no text or letters in the image, portrait orientation"
)

_RATE_LIMIT_WAIT = 7   # seconds between requests

_MODERATION_SOFTEN_SUFFIX = (
    "stylized artistic illustration, symbolic and respectful representation, non-photorealistic"
)


def _is_azure() -> bool:
    base = settings.AZURE_OPENAI_BASE.lower()
    return "openai.azure.com" in base or "cognitiveservices.azure.com" in base


def _build_request(prompt: str) -> urllib.request.Request:
    """Build the correct HTTP request for either standard OpenAI or Azure OpenAI."""
    if _is_azure():
        url = (
            f"{settings.AZURE_OPENAI_BASE}/openai/deployments/{settings.AZURE_OPENAI_MODEL}"
            f"/images/generations?api-version={settings.AZURE_OPENAI_VERSION}"
        )
        payload = json.dumps({"prompt": prompt, "n": 1, "size": "1024x1536"}).encode()
        headers = {
            "Content-Type": "application/json",
            "api-key": settings.AZURE_OPENAI_KEY,
        }
    else:
        # Standard OpenAI
        url = "https://api.openai.com/v1/images/generations"
        payload = json.dumps({
            "model": settings.AZURE_OPENAI_MODEL or "gpt-image-1",
            "prompt": prompt,
            "n": 1,
            "size": "1024x1536",
            "quality": settings.OPENAI_IMAGE_QUALITY,
        }).encode()
        headers = {
            "Content-Type": "application/json",
            "Authorization": f"Bearer {settings.AZURE_OPENAI_KEY}",
        }

    return urllib.request.Request(url, data=payload, headers=headers)


def generate_images(scene_prompts: list[str], job_dir: Path) -> list[Path]:
    """
    Generate one image per scene prompt.
    Saves to job_dir/images/scene_01.png ... scene_N.png
    Returns list of saved paths.
    """
    if not settings.AZURE_OPENAI_KEY:
        raise PermanentError("OPENAI_API_KEY is not set in backend/.env")

    scene_prompts = scene_prompts[: settings.SCENE_IMAGE_COUNT]
    images_dir = job_dir / "images"
    images_dir.mkdir(exist_ok=True)

    saved: list[Path] = []
    for i, prompt in enumerate(scene_prompts, start=1):
        out_path = images_dir / f"scene_{i:02d}.png"
        if out_path.exists():
            log.info("Cache hit — scene %d exists for job %s", i, job_dir.name)
            saved.append(out_path)
            continue

        full_prompt = _build_prompt(prompt)
        mode = "Azure OpenAI" if _is_azure() else "OpenAI"
        log.info("Generating scene %d/%d [%s] for job %s — %s…",
                 i, len(scene_prompts), mode, job_dir.name, prompt[:60])

        img_bytes = _generate_one(full_prompt)
        out_path.write_bytes(img_bytes)
        log.info("Saved scene %d: %s (%d KB)", i, out_path.name, len(img_bytes) // 1024)
        saved.append(out_path)

        if i < len(scene_prompts):
            time.sleep(_RATE_LIMIT_WAIT)

    return saved


def _build_prompt(prompt: str) -> str:
    prompt = prompt.strip()
    if "no text or letters" not in prompt.lower():
        prompt = f"{prompt}, {_STYLE_SUFFIX}"
    return prompt


def _generate_one(prompt: str, retries: int = 3) -> bytes:
    last_error: Exception | None = None
    for attempt in range(1, retries + 1):
        req = _build_request(prompt)
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                result = json.loads(r.read())
        except urllib.error.HTTPError as exc:
            body = exc.read().decode("utf-8", errors="replace")
            last_error = exc

            if exc.code >= 500 and attempt < retries:
                wait = 15 * attempt
                log.warning("Image API HTTP %d (attempt %d/%d) — retrying in %ds",
                            exc.code, attempt, retries, wait)
                time.sleep(wait)
                continue

            error_code = None
            try:
                error_code = json.loads(body).get("error", {}).get("code")
            except (json.JSONDecodeError, AttributeError):
                pass

            if error_code == "moderation_blocked" and attempt < retries:
                log.warning("Image blocked by moderation (attempt %d/%d) — retrying with a softened prompt",
                            attempt, retries)
                prompt = f"{prompt}, {_MODERATION_SOFTEN_SUFFIX}"
                time.sleep(3)
                continue

            if error_code == "moderation_blocked":
                raise PermanentError(
                    "This scene's image was blocked by our AI provider's content safety filters. "
                    "Try rephrasing your topic to avoid depicting specific real people or religious figures."
                ) from exc

            if exc.code in (401, 403):  # bad key / no access — retrying won't help
                raise PermanentError(f"Image API rejected the key (HTTP {exc.code}): {body[:400]}") from exc
            raise RuntimeError(f"Image API HTTP {exc.code}: {body[:400]}") from exc

        items = result.get("data", [])
        if not items:
            raise RuntimeError(f"No data in image API response: {list(result.keys())}")
        item = items[0]
        if item.get("b64_json"):
            return base64.b64decode(item["b64_json"])
        if item.get("url"):
            with urllib.request.urlopen(item["url"], timeout=60) as r:
                return r.read()
        raise RuntimeError(f"No image data in response item: {list(item.keys())}")

    raise RuntimeError("Image generation failed after all retries") from last_error
