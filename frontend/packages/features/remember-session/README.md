# remember-session

Headless feature that keeps a completed Owner or Staff sign-in across closing and reopening the client.

## Public API

- `createRememberSession`, `RememberSessionDependencies`, `sessionStorageKey(apiBaseUrl, accommodationId)` (see `index.ts`).

## Rules

- Persists only the authenticated-session contract plus local version, generation and save time; never passwords, OTPs, identity or permissions, query data or Guest sessions.
- `entities/session` owns the session contract; this feature validates records and coordinates restore/save/remove through `CoordinatedStoragePort`, receives the refresh exchange as a callback, and imports no other feature or platform SDK.
- App providers compose it with sign-in, refresh and sign-out, cache cleanup and the startup gate; `shared/platform/storage` owns Chrome storage with Web Locks (Extension, never synced) or Expo SecureStore (Mobile). Keys isolate backend and property.
- Cold start refreshes before rendering authenticated content. A 401 clears the record; offline or 5xx failures keep it behind a retry screen. A failed write keeps fresh credentials in memory and never replays a consumed refresh token.
- Sign-out deletes the durable record before the network call. Closing the app is not sign-out and does not end a shift; Staff restoration is independent of duty.

## Testing

- Unit tests cover restore, concurrent refresh, corrupt records, offline retry and logout, revocation and scope isolation; the Extension browser fixture exercises real providers with a Chrome storage stand-in.
