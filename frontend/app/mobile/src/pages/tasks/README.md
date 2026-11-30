# Mobile tasks

Task list and task detail for staff: claim, release, complete with evidence and chat.

## Public API

- `TasksPage`, `TaskDetailPage`, type `EvidenceCompletion` (see `index.ts`).

## Rules

- The page composes task queries and the headless claim, assign, release, evidence and completion features; App supplies permissions, actor identity and navigation.
- Task labels, status tones and checkout-inspection helpers come from `entities/task`; do not redefine them here.
- `widgets/task-card` renders cards; its mobile preview preserves the existing layout with mobile typography and mobile status badges.
- Evidence is staged locally (photo/video, up to three) and shown through `TaskEvidence`; the upload feature owns validation and sequential upload, and completion runs only after all uploads succeed. The API has no delete, so saved evidence is never shown as removable.
- The completion modal carries an optional note (`MAX_COMPLETION_NOTE`); releasing a task sends an optional reason (`MAX_HANDOVER_REASON`) through `features/release-task`.
- A cash-order completion that returns `INVENTORY_ORDER_CASH_ANSWER_REQUIRED` switches the modal to the cash question (`lib/cash-answer.ts`); uploaded evidence is not re-sent.
- The detail screen shows Request and Chat tabs only when the task has a chat channel.
- Reassigning to another person exists only in the Extension.
- Initial loads use `LoadingSkeleton`; refreshes keep the data on screen.
