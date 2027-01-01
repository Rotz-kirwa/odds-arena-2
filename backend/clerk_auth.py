"""Emergent-managed Clerk auth, inert until CLERK_PUBLISHABLE_KEY/CLERK_SECRET_KEY
are set: /api/clerk/config for the frontend or app, the /api/__clerk production relay
(zero DNS per app), and the require_user dependency for protected routes."""

import os
from functools import lru_cache

import jwt
import requests
from fastapi import APIRouter, HTTPException, Request, Response
from urllib.parse import urlparse
from starlette.concurrency import run_in_threadpool


CLERK_FRONTEND_API = "https://frontend-api.clerk.dev"
CLERK_BACKEND_API = "https://api.clerk.com/v1"
PROXY_PATH = "/api/__clerk"

# Per-hop headers are never relayed; requests decodes the body, so its encoding goes too.
_HOP_HEADERS = {
    "host", "connection", "keep-alive", "content-length", "transfer-encoding",
    "te", "trailer", "upgrade", "proxy-authorization", "proxy-authenticate",
    "content-encoding",
}

clerk_router = APIRouter(prefix="/api")
def public_origin():
    value = os.getenv("PUBLIC_ORIGIN", "").rstrip("/")
    url = urlparse(value)
    if url.scheme != "https" or not url.hostname or url.username or url.path or url.query or url.fragment:
        raise HTTPException(503, "Public origin is not configured")
    return value


def admin_origin():
    return os.getenv("ADMIN_ORIGIN", "").strip().rstrip("/")


def allowed_origins():
    return {s.strip().rstrip("/") for s in (os.getenv("CORS_ORIGINS", "") + "," +
            os.getenv("PUBLIC_ORIGIN", "") + "," + admin_origin()).split(",") if s.strip() not in ("", "*")}


def _publishable_key() -> str:
    return os.environ.get("CLERK_PUBLISHABLE_KEY", "")


def _secret_key() -> str:
    return os.environ.get("CLERK_SECRET_KEY", "")


def _is_production() -> bool:
    # Only production instances are served through the /api/__clerk proxy.
    return _publishable_key().startswith("pk_live_")


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else ""


def phone_cookie(request: Request) -> str:
    if (not _is_production() and request.url.hostname in ("localhost", "127.0.0.1", "::1")
            and not os.getenv("RENDER") and not os.getenv("VERCEL")):
        return "oa_phone_dev"
    return "__Host-oa_phone"


@clerk_router.get("/clerk/config")
def clerk_config(request: Request, response: Response):
    """What the frontend or app needs to start Clerk (the publishable key is public)."""
    from phone_auth import enabled
    key = _publishable_key()
    response.headers["Cache-Control"] = "private, no-store"
    return {
        "enabled": bool(key and _secret_key()),
        "admin_origin": admin_origin(),
        "onfon": enabled(),
        "phone_session": enabled() and bool(request.cookies.get(phone_cookie(request))),
        "publishable_key": key,
        "proxy_url": PROXY_PATH if _is_production() else "",
    }


@clerk_router.api_route("/__clerk/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
async def clerk_proxy(path: str, request: Request):
    """Relay Clerk's Frontend API through this app's own domain."""
    if not _is_production():
        raise HTTPException(status_code=404)
    headers = {k: v for k, v in request.headers.items() if k.lower() not in _HOP_HEADERS | {"clerk-proxy-url", "clerk-secret-key", "x-forwarded-for", "x-forwarded-host"}}
    headers["Clerk-Proxy-Url"] = f"{public_origin()}{PROXY_PATH}"
    headers["Clerk-Secret-Key"] = _secret_key()
    headers["X-Forwarded-For"] = _client_ip(request)
    headers["Accept-Encoding"] = "gzip"  # requests cannot decode brotli

    body = await request.body()
    req_kwargs: dict = dict(
        params=list(request.query_params.multi_items()),
        headers=headers,
        data=body,
        allow_redirects=False,
        timeout=30,
    )
    try:
        # requests.request creates an isolated session for each incoming request.
        upstream = await run_in_threadpool(requests.request, request.method, f"{CLERK_FRONTEND_API}/{path}", **req_kwargs)
    except requests.RequestException:
        return Response(status_code=502)
    response = Response(content=upstream.content, status_code=upstream.status_code)
    raw = upstream.raw.headers
    for name in {n.lower() for n in raw.keys()} - _HOP_HEADERS:
        # getlist keeps every Set-Cookie separate; joining them breaks sessions.
        for value in raw.getlist(name):
            response.raw_headers.append((name.encode(), value.encode()))
    return response


@lru_cache(maxsize=1)
def _jwks_client(secret_key: str) -> jwt.PyJWKClient:
    # Caches Clerk's signing keys and refetches when it meets a new key id.
    return jwt.PyJWKClient(
        f"{CLERK_BACKEND_API}/jwks",
        # Clerk's edge rejects urllib's default User-Agent (Cloudflare 1010).
        headers={"Authorization": f"Bearer {secret_key}", "User-Agent": "emergent-clerk-auth"},
        lifespan=3600,
        timeout=10,
    )


def verify_session_token(token: str) -> dict:
    """Return the verified claims of a Clerk session token, or raise 401.
    Never hardcode `iss`: preview uses Clerk's dev host, while production uses `https://<domain>/api/__clerk`."""
    try:
        key = _jwks_client(_secret_key()).get_signing_key_from_jwt(token).key
        claims = jwt.decode(token, key=key, algorithms=["RS256"], leeway=5,
                            issuer=os.getenv("CLERK_ISSUER") or None,
                            options={"require": ["sub", "exp", "iat", "nbf", "sid", "iss"]})
        if (claims.get("azp") and claims["azp"] not in allowed_origins()) or claims.get("sts") == "pending":
            raise HTTPException(401, "Invalid session")
        return claims
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired session")


def require_user(request: Request) -> dict:
    """FastAPI dependency: the signed-in user from `Authorization: Bearer`
    (frontend or app getToken()) or Clerk's `__session` cookie; user["user_id"] is stable."""
    auth = request.headers.get("authorization", "")
    if not auth and not request.cookies.get("__session") and not request.cookies.get(phone_cookie(request)):
        raise HTTPException(401, "Not signed in")
    if not auth and request.method not in ("GET", "HEAD") and request.headers.get("origin") not in allowed_origins():
        raise HTTPException(403, "Untrusted origin")
    if not auth and (phone_session := request.cookies.get(phone_cookie(request))):
        return {"phone_session": phone_session}
    if not _secret_key():
        raise HTTPException(status_code=503, detail="Clerk is not configured")
    token = auth[7:] if auth.lower().startswith("bearer ") else request.cookies.get("__session", "")
    if not token:
        raise HTTPException(status_code=401, detail="Not signed in")
    claims = verify_session_token(token)
    return {"user_id": claims["sub"], "session_id": claims.get("sid"), "claims": claims}
