# upload-task-attachment

Headless feature that uploads task attachments and completion evidence.

## Public API

- `taskAttachmentInputSchema` (re-exported from `@repo/entities/task`), `canUploadTaskEvidence`, `UploadTaskAttachmentInput`, `UploadTaskAttachmentDependencies`, `uploadTaskAttachmentMutationOptions`.

## Rules

- Backend is authoritative: only the current staff owner of a `claimed` or `force_assigned` task with completion permission can upload evidence; terminal tasks are read-only.
- Images (JPEG/PNG/WebP) up to 10 MiB and videos (MP4/WebM/QuickTime) up to 50 MiB; upload retry and limits live in this feature, draft and progress presentation in pages.
- `complete-task` owns completion and its invalidation. The Extension only displays evidence; Mobile uploads it through an injected picker (SDKs stay in app `shared/platform/files`).
