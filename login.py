"""One shared password for the server. Browsers get a cookie, other clients send the password in a header."""

import hashlib
import hmac
import os
import secrets
import threading
import time
from pathlib import Path

COOKIE = "songjar"
MAX_AGE = 400 * 24 * 3600  # Browsers do not keep cookies any longer. Opening the app starts it anew.


class Login:
    def __init__(self, password: str, data: Path):
        self.password = password.encode()
        self.lock = threading.Lock()
        self.token = hmac.new(self._key(data / "session-key"), self.password, hashlib.sha256).hexdigest()

    @staticmethod
    def _key(path: Path) -> bytes:
        """A random key, so nobody can work out the password from a cookie. A new password ends all sessions."""
        if not path.exists():
            with open(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "wb") as file:
                file.write(secrets.token_bytes(32))
        return path.read_bytes()

    def check(self, password: bytes) -> bool:
        # One try at a time and a pause after a wrong one, otherwise passwords could be guessed in parallel.
        with self.lock:
            if hmac.compare_digest(password, self.password):
                return True
            time.sleep(1)
            return False

    def allows(self, headers) -> bool:
        for part in headers.get("Cookie", "").split(";"):
            name, _, value = part.strip().partition("=")
            if name == COOKIE and hmac.compare_digest(value.encode(), self.token.encode()):
                return True
        kind, _, password = headers.get("Authorization", "").partition(" ")
        return kind.lower() == "bearer" and self.check(password.strip().encode("latin-1", "replace"))

    def cookie(self, https: bool) -> str:
        return f"{COOKIE}={self.token}; Path=/; Max-Age={MAX_AGE}; HttpOnly; SameSite=Strict" + ("; Secure" if https else "")
