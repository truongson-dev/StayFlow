# Mobile settings

Hotel, personal and utility settings groups, matching the Extension.

## Public API

- `SettingsPage` (see `index.ts`).

## Rules

- App supplies identity, dependencies and permission-gated navigation callbacks; staff profile and access use existing entity queries.
- Language and appearance are stored on the device through `shared/platform/preferences`; App providers apply them live.
- Sound opens the Android settings of the actual `staff-notifications` channel; do not add a competing sound toggle.
- Every row is a title plus one line of state.
