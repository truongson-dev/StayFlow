"""Minimal stdlib client for the instance's REST API and its Mailpit sink. Codes and tokens are never printed."""
import json
import re
import time
import uuid
from urllib.error import HTTPError
from urllib.parse import quote, urlencode
from urllib.request import ProxyHandler, Request, build_opener

PASSWORD = 'DevStaff-2026!'
HOTEL = 'dev-hotel-a'
# The development seed's logins (backend/src/main/resources/db/seeds), by the part each one plays in the replay.
LOGINS = {
    'owner': 'tung.nguyen@songhan.diid.vn',
    'manager': 'huong.pham@songhan.diid.vn',
    'desk1': 'thu.tran@songhan.diid.vn',
    'desk2': 'duyen.ho@songhan.diid.vn',
    'housekeeper1': 'lan.le@songhan.diid.vn',
    'housekeeper2': 'luc.ngo@songhan.diid.vn',
    'housekeeper3': 'hoa.huynh@songhan.diid.vn',
    'accountant': 'ha.bui@songhan.diid.vn',
    'storekeeper': 'huy.nguyen@songhan.diid.vn',
    'agency': 'lienhe@mientrung.diid.vn',
    'admin': 'duy.hoang@ops.diid.vn',
}
# The second hotel (An Nhiên Riverside, external PMS) and its three staff.
ANNHIEN = 'dev-hotel-b'
ANNHIEN_LOGINS = {
    'manager': 'phuc.vo@annhien.diid.vn',
    'desk': 'yen.nguyen@annhien.diid.vn',
    'housekeeper': 'anh.dang@annhien.diid.vn',
}
CODE = re.compile(r'^Verification code: ([0-9]{6})\r?$', re.M)


class ApiError(RuntimeError):
    def __init__(self, method, path, status, body):
        self.status = status
        self.code = body.get('code') if isinstance(body, dict) else None
        self.params = body.get('params') if isinstance(body, dict) else None
        message = body.get('message', '') if isinstance(body, dict) else ''
        detail = f' {self.params}' if self.params else ''
        super().__init__(f'{method} {path} -> {status} {self.code or ""} {message}{detail}'.strip())


class Http:
    def __init__(self, base):
        self.base = base.rstrip('/')
        self.opener = build_opener(ProxyHandler({}))

    def call(self, method, path, body=None, token=None, query=None, headers=None, raw=None, content_type=None):
        url = self.base + path + ('?' + urlencode({k: str(v).lower() if isinstance(v, bool) else v for k, v in query.items() if v is not None}) if query else '')
        data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
        merged = {'Accept': 'application/json', 'Accept-Language': 'en'}
        if data is not None:
            merged['Content-Type'] = content_type or 'application/json'
        if token:
            merged['Authorization'] = 'Bearer ' + token
        merged.update(headers or {})
        request = Request(url, data=data, headers=merged, method=method)
        try:
            with self.opener.open(request, timeout=60) as response:
                payload = response.read()
                json_body = 'json' in (response.headers.get('Content-Type') or '')
        except HTTPError as error:
            text = error.read()
            try:
                parsed = json.loads(text) if text else {}
            except ValueError:
                parsed = {'message': text[:200].decode(errors='replace')}
            raise ApiError(method, path, error.code, parsed) from None
        return json.loads(payload) if payload and json_body else None


class Mail:
    """Reads sign-in and action codes from the instance's own Mailpit, one recipient at a time."""

    def __init__(self, root):
        self.http = Http(root)

    def _ids(self, recipient):
        messages = self.http.call('GET', '/api/v1/messages', query={'limit': 200})['messages']
        return [m['ID'] for m in messages if any(to['Address'] == recipient for to in m['To'])]

    def clear(self, recipient):
        ids = self._ids(recipient)
        if ids:
            self.http.call('DELETE', '/api/v1/messages', {'IDs': ids})

    def code(self, recipient, attempts=100):
        for _ in range(attempts):
            for message_id in self._ids(recipient):
                found = CODE.search(self.http.call('GET', '/api/v1/message/' + quote(message_id))['Text'])
                if found:
                    return found.group(1)
            time.sleep(0.2)
        raise RuntimeError(f'No verification code reached {recipient}')


def idempotency():
    return {'Idempotency-Key': uuid.uuid4().hex}


class Actor:
    """Replay actor: authenticate, then separately ensure staff duty for the planned operations."""

    def __init__(self, http, mail, email, kind='STAFF', hours=8, hotel=HOTEL):
        self.http, self.mail, self.email, self.kind, self.hours, self.hotel = http, mail, email, kind, hours, hotel
        self.access = self.refresh = self._id = None
        self.issued = 0.0

    @property
    def id(self):
        if self._id is None:
            self._id = self.get('/api/authentication/me')['id']
        return self._id

    def sign_in(self):
        self.mail.clear(self.email)
        body = {'email': self.email, 'password': PASSWORD, 'type': self.kind}
        if self.kind == 'STAFF':
            body['accommodationId'] = self.hotel
        try:
            challenge = self.http.call('POST', '/api/authentication/otp/request', body)
        except ApiError as error:
            if error.code != 'OTP_COOLDOWN':
                raise
            wait = int((error.params or {}).get('retryAfterSeconds', 60))
            if wait > 120:
                # A code issued on a later clock (a sign-in at wall time before the replay) blocks this one for days.
                raise RuntimeError(f'{self.email} already has a sign-in code from a later clock, so it cannot sign in '
                                   'before then. Replay a fresh instance before anyone signs in.') from None
            time.sleep(wait + 1)
            challenge = self.http.call('POST', '/api/authentication/otp/request', body)
        result = self.http.call('POST', '/api/authentication/otp/verify',
                                {'challengeId': challenge['challengeId'], 'code': self.mail.code(self.email)})
        if result.get('status', 'AUTHENTICATED') != 'AUTHENTICATED' or not result.get('accessToken'):
            raise RuntimeError(f'{self.email} could not sign in')
        self._keep(result)
        if self.kind == 'STAFF':
            path = f'/api/staff/accommodations/{quote(self.hotel, safe="")}/work-shifts/current'
            current = self.get(path)
            if not current.get('shift'):
                self.post(path + '/start', {'durationHours': self.hours})
        return self

    def _keep(self, result):
        self.access, self.refresh, self.issued = result['accessToken'], result['refreshToken'], time.monotonic()

    def token(self):
        if self.access is None:
            self.sign_in()
        elif time.monotonic() - self.issued > 600:
            self._keep(self.http.call('POST', '/api/authentication/refresh', {'token': self.refresh}))
        return self.access

    def call(self, method, path, body=None, **options):
        return self.http.call(method, path, body, token=self.token(), **options)

    def get(self, path, **query):
        return self.call('GET', path, query=query or None)

    def post(self, path, body=None, **options):
        return self.call('POST', path, body, **options)

    def upload(self, path, field_values, file_name, data, mime='image/jpeg'):
        boundary = uuid.uuid4().hex
        parts = []
        for name, value in field_values.items():
            parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n'.encode())
        parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="{file_name}"\r\n'
                     f'Content-Type: {mime}\r\n\r\n'.encode() + data + b'\r\n')
        parts.append(f'--{boundary}--\r\n'.encode())
        return self.call('POST', path, raw=b''.join(parts), content_type='multipart/form-data; boundary=' + boundary)
