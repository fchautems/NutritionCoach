from contextlib import contextmanager
import unittest
from urllib.parse import urlsplit, parse_qs
from withings_oauth_prototype import (
    access_for_account, authorization_url, validate_callback, parse_tokens,
    WithingsAuthorizationError,
)


def reply(access="new-access", refresh="new-refresh", user=123):
    return {"status": 0, "body": {"userid": user, "access_token": access,
            "refresh_token": refresh, "expires_in": 10800}}


class OAuthTest(unittest.TestCase):
    def setUp(self):
        self.saved = {"local": parse_tokens(reply("old-access", "old-refresh"), 0)}
        self.events = []

    @contextmanager
    def lock(self, account):
        self.events.append("locked")
        try:
            yield
        finally:
            self.events.append("unlocked")

    def run_access(self, *, now=20000, force=False, user=123, failure=False):
        def rotate(old):
            self.assertEqual(self.events[-1], "locked")
            self.events.append(("rotate", old))
            ix = len([e for e in self.events if isinstance(e, tuple)])
            return reply("new-access-" + str(ix), "new-refresh-" + str(ix), user)
        def persist(account, fresh):
            self.events.append("saved")
            if failure:
                raise OSError("storage unavailable")
            self.saved[account] = fresh
        return access_for_account("local", locked=self.locked, load=self.saved.__getitem__,
                                  save=persist, refresh=rotate, now=lambda: now, force=force)

    def locked(self, account):
        return self.lock(account)

    def test_demo_and_default_use_same_minimum_provider_scope(self):
        args = "test-id", "https://example.test/withings/callback", "s"*43
        demo = parse_qs(urlsplit(authorization_url(*args, demo=True)).query)
        real = parse_qs(urlsplit(authorization_url(*args)).query)
        self.assertEqual(demo.pop("mode"), ["demo"])
        self.assertEqual(demo, real)
        self.assertEqual(real["scope"], ["user.metrics"])

    def test_reject_mismatch_and_insecure_callback(self):
        with self.assertRaises(WithingsAuthorizationError):
            validate_callback("a"*43, "b"*43, "sample")
        with self.assertRaises(WithingsAuthorizationError):
            authorization_url("app", "http://example.test", "a"*43)
        self.assertEqual(validate_callback("a"*43, "a"*43, "sample"), "sample")

    def test_valid_access_does_not_refresh(self):
        self.assertEqual(self.run_access(now=100), "old-access")
        self.assertEqual(self.events, ["locked", "unlocked"])

    def test_sequential_refresh_uses_durable_replacement(self):
        self.assertEqual(self.run_access(), "new-access-1")
        self.assertEqual(self.saved["local"].refresh, "new-refresh-1")
        self.assertEqual(self.run_access(force=True), "new-access-2")
        self.assertEqual(self.events, ["locked", ("rotate", "old-refresh"), "saved", "unlocked",
                                       "locked", ("rotate", "new-refresh-1"), "saved", "unlocked"])

    def test_storage_failure_prevents_using_new_access(self):
        with self.assertRaises(OSError):
            self.run_access(failure=True)
        self.assertEqual(self.saved["local"].access, "old-access")

    def test_refuse_refresh_for_a_different_account(self):
        with self.assertRaises(WithingsAuthorizationError):
            self.run_access(user=321)
        self.assertNotIn("saved", self.events)
        self.assertEqual(self.saved["local"].user_id, "123")

    def test_tokens_redacted_in_default_repr(self):
        self.assertNotIn("old-access", repr(self.saved["local"]))
        self.assertNotIn("old-refresh", repr(self.saved["local"]))
