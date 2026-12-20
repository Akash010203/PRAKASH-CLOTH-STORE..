import time
from typing import Dict, Tuple

from fastapi import Request

_RATE_BUCKETS: Dict[str, Tuple[int, float]] = {}
_ADMIN_FAILS: Dict[str, Tuple[int, float, float]] = {}

ALLOWED_IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".gif"}


def get_client_ip(request: Request) -> str:
    xff = request.headers.get("x-forwarded-for", "")
    if xff:
        first = xff.split(",")[0].strip()
        if first:
            return first[:64]
    real_ip = request.headers.get("x-real-ip", "").strip()
    if real_ip:
        return real_ip[:64]
    if request.client and request.client.host:
        return request.client.host[:64]
    return "127.0.0.1"


def _prune(store: dict, max_size: int = 5000):
    if len(store) <= max_size:
        return
    now = time.time()
    dead = [k for k, v in store.items() if now > max(v[1], v[-1])]
    for k in dead:
        store.pop(k, None)


def check_rate_limit(namespace: str, key: str, limit: int, window_sec: int) -> Tuple[bool, int]:
    _prune(_RATE_BUCKETS)
    bucket_key = f"{namespace}:{key}"
    now = time.time()
    entry = _RATE_BUCKETS.get(bucket_key)
    if not entry or now >= entry[1]:
        _RATE_BUCKETS[bucket_key] = (1, now + window_sec)
        return True, 0
    count, reset_at = entry
    if count >= limit:
        return False, max(1, int(reset_at - now))
    _RATE_BUCKETS[bucket_key] = (count + 1, reset_at)
    return True, 0


def check_admin_lock(ip: str, max_failures: int = 10) -> Tuple[bool, int]:
    now = time.time()
    entry = _ADMIN_FAILS.get(ip)
    if not entry:
        return False, 0
    fails, window_reset, blocked_until = entry
    if blocked_until > now:
        return True, max(1, int(blocked_until - now))
    if now > window_reset:
        _ADMIN_FAILS.pop(ip, None)
        return False, 0
    if fails >= max_failures:
        blocked = now + 900
        _ADMIN_FAILS[ip] = (fails, window_reset, blocked)
        return True, 900
    return False, 0


def record_admin_failure(ip: str, max_failures: int = 10, window_sec: int = 900, lock_sec: int = 900) -> int:
    _prune(_ADMIN_FAILS)
    now = time.time()
    entry = _ADMIN_FAILS.get(ip)
    if not entry or now > entry[1]:
        _ADMIN_FAILS[ip] = (1, now + window_sec, 0.0)
        return max(0, max_failures - 1)
    fails, window_reset, blocked_until = entry
    fails += 1
    if fails >= max_failures:
        blocked_until = now + lock_sec
    _ADMIN_FAILS[ip] = (fails, window_reset, blocked_until)
    return max(0, max_failures - fails)


def clear_admin_failures(ip: str) -> None:
    _ADMIN_FAILS.pop(ip, None)


def is_valid_image_bytes(data: bytes, filename: str) -> Tuple[bool, str]:
    if not data or len(data) > 5 * 1024 * 1024:
        return False, "Image must be between 1 byte and 5 MB"
    lower = (filename or "").lower().strip()
    ext = ""
    if "." in lower:
        ext = "." + lower.rsplit(".", 1)[-1]
    if ext not in ALLOWED_IMAGE_EXTS:
        return False, "Only JPG, PNG, WEBP, and GIF image files are allowed"
    # Verify file header magic bytes (prevents SVG/HTML/script spoofing)
    is_jpeg = data.startswith(b"\xff\xd8\xff")
    is_png = data.startswith(b"\x89PNG\r\n\x1a\n")
    is_gif = data.startswith(b"GIF87a") or data.startswith(b"GIF89a")
    is_webp = len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP"
    if not (is_jpeg or is_png or is_gif or is_webp):
        return False, "Uploaded file content is not a valid JPG, PNG, GIF, or WEBP image"
    return True, ext
