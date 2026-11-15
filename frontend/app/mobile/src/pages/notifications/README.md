# Mobile notifications

Notification inbox for the signed-in staff member or Owner.

## Public API

- `NotificationsPage` (see `index.ts`).

## Rules

- Uses the shared `@di/ui` feed filters, date headings and rows; times use the hotel clock (`HH:mm dd/MM/yyyy`).
- Opening the inbox or changing filters only reads; "Read all" uses `features/read-notification`.
- Selecting a row delegates to App, which verifies recipient and session, marks it read and opens the target task or channel.
- `WORK_SHIFT_ENDING` and `GUEST_QR_READY` have no screen of their own: App reopens the shift-ending or guest QR dialog instead.
- `DEBT_DUE` stays inbox-only; debts are settled in Console.
- The push-not-configured notice appears only on builds without a Firebase configuration (`isPushConfigured`).
