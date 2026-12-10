"""Unwired Withings OAuth helpers. No network, secrets, persistence or endpoints here."""
from dataclasses import dataclass, field
from hmac import compare_digest
from typing import Callable, ContextManager
from urllib.parse import urlencode, urlsplit


AUTHORIZE_URL = "https://account.withings.com/oauth2_user/authorize2"
TOKEN_URL = "https://wbsapi.withings.net/v2/oauth2"


class WithingsAuthorizationError(ValueError):
    """Safe to report without including response data, credentials or tokens."""


@dataclass(frozen=True)
class Tokens:
    user_id: str
    access: str = field(repr=False)
    refresh: str = field(repr=False)
    expires_at: int


def authorization_url(client_id, callback_uri, state, *, demo=False):
    """Use a registered HTTPS callback and a freshly generated, already stored state."""
    url = urlsplit(callback_uri)
    if (url.scheme != "https" or not url.hostname or url.username or url.password
            or url.fragment or not client_id or not isinstance(state, str)
            or not state.isascii() or len(state) < 32):
        raise WithingsAuthorizationError("Invalid OAuth configuration")
    params = dict(response_type="code", client_id=client_id, redirect_uri=callback_uri,
                  scope="user.metrics", state=state)
    if demo:
        params["mode"] = "demo"
    return AUTHORIZE_URL + "?" + urlencode(params)


def validate_callback(expected_state, returned_state, code):
    """Caller must atomically consume the stored, session-bound state before exchange."""
    if (not isinstance(expected_state, str) or not expected_state.isascii()
            or len(expected_state) < 32 or not isinstance(returned_state, str)
            or not returned_state.isascii() or not compare_digest(expected_state, returned_state)
            or not isinstance(code, str) or not code or len(code) > 2048):
        raise WithingsAuthorizationError("Invalid or denied Withings callback")
    return code


def parse_tokens(payload, issued_at):
    if not isinstance(payload, dict) or type(payload.get("status")) is not int or payload["status"] != 0:
        raise WithingsAuthorizationError("Withings did not authorize access")
    body = payload.get("body")
    if not isinstance(body, dict):
        raise WithingsAuthorizationError("Invalid Withings authorization response")
    user_id = body.get("userid")
    expiry = body.get("expires_in")
    access, refresh = body.get("access_token"), body.get("refresh_token")
    if (type(user_id) not in (int, str) or not str(user_id).isascii() or not str(user_id).isdecimal()
            or type(issued_at) is not int or type(expiry) is not int or expiry <= 0
            or not isinstance(access, str) or not access or not isinstance(refresh, str) or not refresh):
        raise WithingsAuthorizationError("Incomplete Withings authorization response")
    return Tokens(str(user_id), access, refresh, issued_at + expiry)


def access_for_account(account: str, *,
                       locked: Callable[[str], ContextManager[None]],
                       load: Callable[[str], Tokens],
                       save: Callable[[str, Tokens], None],
                       refresh: Callable[[str], dict],
                       now: Callable[[], int], force=False) -> str:
    """Save a rotated token durably before using the new bearer. Lock across workers."""
    with locked(account):
        current = load(account)
        if not force and current.expires_at > now() + 60:
            return current.access
        issued_at = now()
        fresh = parse_tokens(refresh(current.refresh), issued_at)
        if fresh.user_id != current.user_id:
            raise WithingsAuthorizationError("Withings account changed during renewal")
        save(account, fresh)  # Must return only after durable, atomic storage.
        return fresh.access
