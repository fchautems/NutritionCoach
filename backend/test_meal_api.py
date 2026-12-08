import base64
import http.client
import json
import threading
import unittest
from http.server import HTTPServer
from unittest.mock import patch
from urllib.error import HTTPError

import meal_api

MEAL = {"aliments": [{"aliment": "Poulet", "preparation": "cuit au curry",
                      "grammes": 160, "incertitude": "moyenne"}], "note": "Sauce non pesée."}
JPEG = base64.b64encode(b"\xff\xd8test\xff\xd9").decode()


def response(meal=MEAL, status="completed", kind="output_text"):
    return {"status": status, "output": [
        {"type": "reasoning"},
        {"type": "message", "content": [{"type": kind, "text": json.dumps(meal)}]}]}


class MealApiTest(unittest.TestCase):
    def test_photo_description_and_privacy(self):
        body = meal_api.make_request({"description": "Poulet curry", "jpeg": JPEG}, "test")
        self.assertIs(body["store"], False)
        self.assertTrue(body["text"]["format"]["strict"])
        parts = body["input"][0]["content"]
        self.assertEqual([p["type"] for p in parts], ["input_text", "input_image"])
        self.assertEqual(parts[1]["detail"], "low")

    def test_text_and_photo_can_be_used_independently(self):
        for data in ({"description": "Poulet curry"}, {"jpeg": JPEG}):
            self.assertEqual(len(meal_api.make_request(data, "test")["input"][0]["content"]), 1)

    def test_rejects_empty_or_extra_data(self):
        for data in ({}, {"description": " "}, {"description": "x", "profile": {}},
                     {"jpeg": "https://example.org/photo.jpg"}, {"jpeg": "AAAA"}, {"description": 4}):
            with self.subTest(data=data), self.assertRaises(meal_api.InvalidMeal):
                meal_api.make_request(data, "test")

    def test_result_validation_and_refusal(self):
        self.assertEqual(meal_api.parse_result(response()), MEAL)
        for value in (-1, 0, True, 100000, float("nan")):
            bad = {**MEAL, "aliments": [{**MEAL["aliments"][0], "grammes": value}]}
            with self.subTest(value=value), self.assertRaises(meal_api.InvalidResult):
                meal_api.parse_result(response(bad))
        with self.assertRaises(meal_api.InvalidResult):
            meal_api.parse_result(response(status="incomplete"))
        with self.assertRaises(meal_api.InvalidResult):
            meal_api.parse_result(response(kind="refusal"))

    def test_provider_mapping_and_key_not_in_payload(self):
        with patch("meal_api.build_opener") as opener:
            opened = opener.return_value.open
            opened.return_value.__enter__.return_value.read.return_value = json.dumps(response()).encode()
            self.assertEqual(meal_api.analyze({"test": True}, "test-secret"), MEAL)
            req = opened.call_args.args[0]
            self.assertEqual(req.full_url, "https://api.openai.com/v1/responses")
            self.assertEqual(req.headers["Authorization"], "Bearer test-secret")
            self.assertNotIn(b"test-secret", req.data)

    def test_authenticated_http_and_cap(self):
        seen = []
        def fake_call(payload, key):
            seen.append((payload, key))
            return MEAL
        with HTTPServer(("127.0.0.1", 0), meal_api.handler_for("test-token", "server-secret", "test", fake_call, 1)) as server:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            def post(data, token="test-token"):
                with self.subTest(data=data, token=token):
                    conn = http.client.HTTPConnection(*server.server_address, timeout=3)
                    try:
                        conn.request("POST", "/v1/meal", json.dumps(data), {
                            "Content-Type": "application/json", "Authorization": f"Bearer {token}"})
                        res = conn.getresponse()
                        return res.status, json.loads(res.read())
                    finally:
                        conn.close()
            try:
                self.assertEqual(post({"jpeg": JPEG}, "wrong")[0], 401)
                self.assertEqual(post({"jpeg": "invalid"})[0], 400)
                self.assertEqual(post({"description": "Poulet curry"}), (200, MEAL))
                self.assertEqual(post({"jpeg": JPEG}), (429, {"error": "local_limit"}))
                self.assertEqual(len(seen), 1)
                self.assertEqual(seen[0][1], "server-secret")
            finally:
                server.shutdown()
                thread.join()

    def test_provider_quota_does_not_leak_contents(self):
        def failing(*_):
            raise HTTPError(meal_api.ENDPOINT, 429, "private provider details", {}, None)
        with HTTPServer(("127.0.0.1", 0), meal_api.handler_for("test-token", "server-secret", "test", failing)) as server:
            thread = threading.Thread(target=server.handle_request, daemon=True)
            thread.start()
            conn = http.client.HTTPConnection(*server.server_address, timeout=3)
            try:
                conn.request("POST", "/v1/meal", '{"description":"Poulet"}', {
                    "Content-Type": "application/json", "Authorization": "Bearer test-token"})
                res = conn.getresponse()
                self.assertEqual((res.status, json.loads(res.read())), (429, {"error": "provider_limit"}))
            finally:
                conn.close()
                thread.join(timeout=3)


if __name__ == "__main__":
    unittest.main()
