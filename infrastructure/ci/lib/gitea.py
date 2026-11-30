"""Gitea Generic Packages: `<base>/<version>/<file>`, authenticated with the registry credentials."""
import json
import os
from urllib.error import HTTPError
from urllib.parse import quote

from .http_client import MIB, basic_headers, open_url, request

_INHERIT = object()


def registry_auth(message="Registry/package credentials are required", unset_is_error=True):
    """Basic auth from REGISTRY_USER and REGISTRY_TOKEN.

    Empty credentials are the ValueError `message`; unset ones are a KeyError, or the same ValueError without `unset_is_error`.
    """
    def headers():
        if unset_is_error:
            return basic_headers(os.environ["REGISTRY_USER"], os.environ["REGISTRY_TOKEN"], message)
        return basic_headers(os.environ.get("REGISTRY_USER", ""), os.environ.get("REGISTRY_TOKEN", ""), message)
    return headers


class Packages:
    """`auth` is called for every request and returns its headers (see http_client.basic_headers)."""

    def __init__(self, base, auth, *, timeout, limit=32 * MIB, oversize=None, redirects=True, credential_free=False,
                 listing=None):
        """`limit` and `oversize` cap every response; `listing` overrides them for file listings (`limit=`, `oversize=`)."""
        self.base, self.auth, self.timeout = base.rstrip("/"), auth, timeout
        self.limit, self.oversize, self.redirects, self.credential_free = limit, oversize, redirects, credential_free
        self.listing = listing or {}

    def url(self, version, name=""):
        return self.base + "/" + quote(version, safe="") + ("/" + quote(name, safe="") if name else "")

    def _call(self, url, method, data=None, headers=None, limit=_INHERIT, oversize=_INHERIT):
        return request(url, method=method, data=data, headers={**self.auth(), **(headers or {})}, timeout=self.timeout,
                       limit=self.limit if limit is _INHERIT else limit,
                       oversize=self.oversize if oversize is _INHERIT else oversize,
                       redirects=self.redirects, credential_free=self.credential_free)

    def stream(self, version, name):
        """The open response for a large download; read it with copy_hashed."""
        return open_url(self.url(version, name), headers=self.auth(), timeout=self.timeout, redirects=self.redirects,
                        credential_free=self.credential_free)

    def get(self, version, name):
        return self._call(self.url(version, name), "GET")

    def put(self, version, name, body, size=None):
        """`body` is bytes or an open binary file; a file needs its `size`."""
        headers = {"Content-Type": "application/octet-stream"}
        if size is not None:
            headers["Content-Length"] = str(size)
        return self._call(self.url(version, name), "PUT", body, headers)

    def files(self, version, **limits):
        """The file entries of a version (Gitea computes their sha256), or [] when the version does not exist yet.

        The listing lives under /api/v1/packages while the bytes live under /api/packages.
        """
        url = self.url(version).replace("/api/packages/", "/api/v1/packages/", 1) + "/files"
        try:
            return json.loads(self._call(url, "GET", **{**self.listing, **limits}))
        except HTTPError as error:
            if error.code == 404:
                return []
            raise

    def put_once(self, version, name, body, *, size=None, digest=None, differs=None):
        """Write-once. A 409 is accepted only when the stored file is the same one.

        Same means equal bytes, or, with `digest`, the same SHA-256 in Gitea's own listing. A different file re-raises
        the HTTPError, or raises `differs()` when given.
        """
        try:
            self.put(version, name, body, size)
        except HTTPError as error:
            if error.code != 409:
                raise
            if digest is None:
                same = self.get(version, name) == body
            else:
                same = {item["name"]: item["sha256"] for item in self.files(version)}.get(name) == digest
            if not same:
                if differs is None:
                    raise
                raise differs() from None
