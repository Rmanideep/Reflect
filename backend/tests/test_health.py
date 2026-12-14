import asyncio
import json
import unittest

from app.main import app


async def _asgi_get(path: str) -> tuple[int, bytes]:
    """Invoke the FastAPI ASGI app directly for a GET request without external HTTP clients."""
    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": "GET",
        "scheme": "http",
        "path": path,
        "raw_path": path.encode("ascii"),
        "query_string": b"",
        "headers": [],
        "server": ("127.0.0.1", 8000),
    }

    status_code = 500
    body_parts: list[bytes] = []

    async def receive() -> dict:
        return {"type": "http.request", "body": b"", "more_body": False}

    async def send(message: dict) -> None:
        nonlocal status_code
        if message["type"] == "http.response.start":
            status_code = message["status"]
        elif message["type"] == "http.response.body":
            body_parts.append(message.get("body", b""))

    await app(scope, receive, send)
    return status_code, b"".join(body_parts)


class HealthEndpointsTest(unittest.TestCase):
    def test_root_endpoint(self) -> None:
        status, body = asyncio.run(_asgi_get("/"))
        self.assertEqual(status, 200)
        payload = json.loads(body)
        self.assertEqual(payload["message"], "Welcome to Reflect API")
        self.assertEqual(payload["status"], "running")
        self.assertEqual(payload["version"], "0.1.0")

    def test_health_endpoint(self) -> None:
        status, body = asyncio.run(_asgi_get("/health"))
        self.assertEqual(status, 200)
        payload = json.loads(body)
        self.assertEqual(payload["status"], "healthy")
        self.assertEqual(payload["environment"], "development")

    def test_docs_and_openapi_endpoints(self) -> None:
        docs_status, docs_body = asyncio.run(_asgi_get("/docs"))
        self.assertEqual(docs_status, 200)
        self.assertIn(b"Swagger UI", docs_body)

        openapi_status, openapi_body = asyncio.run(_asgi_get("/openapi.json"))
        self.assertEqual(openapi_status, 200)
        schema = json.loads(openapi_body)
        self.assertEqual(schema["info"]["title"], "Reflect API")
        self.assertIn("/health", schema["paths"])


if __name__ == "__main__":
    unittest.main()
