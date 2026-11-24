"""Read-only client of the Gitea Actions API, authenticated with the job token."""
import json
import re
import urllib.error

from . import http_client

MAX_ARCHIVE = 512 * 1024 * 1024
TIMEOUT = 45
REFUSED = "Artifact API redirect refused; credentials must stay on the configured server"


class Api:
    def __init__(self, env):
        self.base = env["CI_API_URL"].rstrip("/")
        self.repo = env["CI_REPOSITORY"]
        if not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", self.repo):
            raise ValueError("Invalid repository identity")
        if not self.base.endswith("/api/v1"):
            raise ValueError("Expected the native Gitea API endpoint")
        self.server = self.base[:-len("/api/v1")]
        self.prefix = f"/repos/{self.repo}/actions"
        token = env["CI_ACTIONS_TOKEN"]
        if not token or any(character.isspace() for character in token):
            raise ValueError("Missing or invalid Actions job token")
        self.headers = http_client.token_headers(token)

    def read(self, path, limit=MAX_ARCHIVE, artifact=False):
        """The artifact download route is public and gets no token; every other route is sent with it."""
        url = self.server + path if artifact else self.base + self.prefix + path
        try:
            return http_client.request(url, headers={} if artifact else self.headers, timeout=TIMEOUT, limit=limit,
                                       oversize="Actions response exceeds size limit", redirects=REFUSED)
        except urllib.error.HTTPError as error:
            if artifact and error.code == 404:
                return None
            raise ValueError(f"Actions artifact API returned HTTP {error.code}") from None

    def json(self, path):
        return json.loads(self.read(path, 8 * 1024 * 1024))

    def artifact_bytes(self, run, name):
        if run.get("repository", {}).get("private") is not False:
            raise ValueError("Legacy artifact download requires a public repository; private transport is unsupported")
        # Gitea 1.27's REST artifacts API omits files uploaded by the pinned v3 action.
        # Its native UI download route supports those files and binds the run attempt.
        path = (f'/{self.repo}/actions/runs/{run["id"]}/artifacts/{name}'
                f'?attempt={run["run_attempt"]}')
        return self.read(path, artifact=True)
