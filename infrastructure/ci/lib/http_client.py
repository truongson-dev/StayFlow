"""Authenticated HTTP requests, written once: redirect policy, size caps, timeouts and credential headers.

Every caller states its own timeout, size cap and redirect policy: those differ on purpose (a 30 s evidence read, a 600 s
binary upload, an anonymous staging download) and are part of each caller's contract, not a default of this module.

    redirects=True       follow redirects (the stock urllib behaviour)
    redirects=False      a 3xx answer is an HTTPError like any other non-2xx status
    redirects="message"  refuse any redirect with ValueError(message), so credentials never leave the configured server
"""
import base64
import hashlib
from urllib.parse import urlsplit
import urllib.request

MIB = 1024 * 1024
REFUSED = "Authenticated redirects are not allowed"


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def __init__(self, message=REFUSED):
        self.message = message

    def redirect_request(self, *args, **kwargs):
        raise ValueError(self.message)


class _StatusOnly(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None  # urllib then raises the 3xx response as an HTTPError


def opener(redirects=True):
    if redirects is True:
        return urllib.request.build_opener()
    if redirects is False:
        return urllib.request.build_opener(_StatusOnly())
    return urllib.request.build_opener(NoRedirect(redirects))


def endpoint(url):
    """Refuse anything but a plain http(s) URL without embedded credentials or fragment."""
    parsed = urlsplit(url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname or parsed.username or parsed.password or parsed.fragment:
        raise ValueError("Expected a credential-free HTTP(S) package endpoint")


# Authentication: the header is built per request so credentials are read when used, never at import.

def basic_headers(user, token, message="Registry/package credentials are required"):
    if not user or not token:
        raise ValueError(message)
    return {"Authorization": "Basic " + base64.b64encode(f"{user}:{token}".encode()).decode()}


def token_headers(token):
    return {"Authorization": "token " + token}


# Requests

def open_url(url, *, method=None, data=None, headers=None, timeout, redirects=True, credential_free=False):
    """The open response (a context manager); a non-2xx status raises HTTPError."""
    if credential_free:
        endpoint(url)
    request = urllib.request.Request(url, data=data, method=method or ("GET" if data is None else "PUT"), headers=headers or {})
    return opener(redirects).open(request, timeout=timeout)


def read(response, limit=None, oversize=None):
    """At most `limit` bytes. With `oversize`, a longer body is an error; without it the body is cut silently."""
    if limit is None:
        return response.read()
    if oversize is None:
        return response.read(limit)
    data = response.read(limit + 1)
    if len(data) > limit:
        raise ValueError(oversize)
    return data


def request(url, *, method=None, data=None, headers=None, timeout, limit=None, oversize=None, redirects=True,
            credential_free=False):
    with open_url(url, method=method, data=data, headers=headers, timeout=timeout, redirects=redirects,
                  credential_free=credential_free) as response:
        return read(response, limit, oversize)


def copy_hashed(response, target):
    """Stream a response into the open binary file `target`; returns the SHA-256 of what was written."""
    hasher = hashlib.sha256()
    while chunk := response.read(MIB):
        hasher.update(chunk)
        target.write(chunk)
    return hasher.hexdigest()
