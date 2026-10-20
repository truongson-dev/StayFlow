# edit-internal-task

Headless feature that edits a receptionist's internal request (content and request media).

## Public API

- `editInternalTaskSchema`, `canEditInternalTask(task, access)`, `EditInternalTaskDependencies`.
- `editInternalTaskMutationOptions(dependencies)`: one multipart mutation; invalidates the task detail, attachments, activity and accommodation lists.

## Rules

- Requires `task.task.create`; the task source and status are immutable inputs, and other creators and existing assignees may be edited.
- The timestamp prevents stale overwrites; new files and content save in one backend transaction; retry is disabled.
- Pages own the draft, picker and modal composition.
