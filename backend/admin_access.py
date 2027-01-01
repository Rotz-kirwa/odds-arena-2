"""Admin access is bound to two server-configured Clerk identities and email OTP."""
import json
import os
from urllib.parse import quote

import requests
from fastapi import HTTPException

from clerk_auth import CLERK_BACKEND_API, _is_production, admin_origin


def admin_accounts() -> dict[str, str]:
    try:
        mapping = json.loads(os.getenv("ADMIN_ACCOUNTS", "{}"))
    except ValueError:
        return {}
    if not isinstance(mapping, dict) or len(mapping) != 2:
        return {}
    if not all(uid.startswith("user_") and isinstance(email, str) and email.count("@") == 1
               and email.isascii() and email == email.strip() for uid, email in mapping.items()):
        return {}
    accounts = {uid: email.lower() for uid, email in mapping.items()}
    return accounts if len(set(accounts.values())) == 2 else {}


def _get(client: requests.Session, resource: str, identifier: str) -> dict:
    response = client.get(f"{CLERK_BACKEND_API}/{resource}/{quote(identifier, safe='')}", timeout=8)
    if response.status_code == 404:
        raise HTTPException(403, "Admin sign-in required")
    response.raise_for_status()
    return response.json()


def verify_admin(user: dict, email: str) -> None:
    """Validate the signed session against Clerk, never a role or strategy from the browser."""
    uid, sid = user["user_id"], user.get("session_id")
    if _is_production() and (not admin_origin().startswith("https://")
                             or user.get("claims", {}).get("azp") != admin_origin()):
        raise HTTPException(403, "Use the admin domain to sign in")
    if not sid or user.get("claims", {}).get("act"):
        raise HTTPException(403, "Sign in using an admin email code")
    try:
        with requests.Session() as client:
            client.headers.update({"Authorization": "Bearer " + os.environ["CLERK_SECRET_KEY"],
                                   "Clerk-API-Version": "2025-11-10"})
            session = _get(client, "sessions", sid)
            if (session.get("id") != sid or session.get("user_id") != uid or session.get("actor")
                    or session.get("status") != "active" or not session.get("client_id")):
                raise HTTPException(403, "Admin session unavailable")
            device = _get(client, "clients", session["client_id"])
            # Clerk records the last strategy per client. Reject ambiguous multi-session clients.
            if (device.get("last_authentication_strategy") != "email_code" or device.get("revoked_at")
                    or device.get("session_ids") != [sid] or device.get("last_active_session_id") not in (None, sid)):
                raise HTTPException(403, "Sign in using an admin email code")
            profile = _get(client, "users", uid)
    except requests.RequestException:
        raise HTTPException(503, "Unable to verify admin access") from None

    addresses = profile.get("email_addresses") or []
    if (profile.get("id") != uid or profile.get("banned") or profile.get("locked")
            or len(addresses) != 1 or profile.get("primary_email_address_id") != addresses[0].get("id")
            or addresses[0].get("email_address", "").lower() != email
            or (addresses[0].get("verification") or {}).get("status") != "verified"):
        raise HTTPException(403, "Verified admin email required")
