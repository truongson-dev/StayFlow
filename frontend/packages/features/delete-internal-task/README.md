# delete-internal-task

Headless feature that deletes a receptionist's internal request.

## Public API

- `canDeleteInternalTask(task, access)`: eligibility (`task.task.create`, non-terminal, unowned, staff-created manual request).
- `deleteInternalTaskMutationOptions(dependencies)`: sends DELETE, drops the task detail cache and invalidates accommodation task lists and notification inbox/count queries.

## Rules

- The backend rechecks under a row lock and owns permanent cleanup of task, media and notifications.
- Pages own the confirmation; the feature has no UI or platform dependency and no automatic retry.
