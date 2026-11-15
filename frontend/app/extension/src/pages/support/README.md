# Support

Hotel-scoped support tickets in the extension: list, creation and detail with the conversation, reached from Settings.

- Pages own presentation and navigation reporting. `entities/support` owns reads, attachment contracts and the shared category, status and party labels; `features/manage-support-ticket` owns validation, submission checkpoints and multipart upload.
- Owner and Staff can create and reply; handler actions are intentionally absent. Completed tickets remain replyable per the backend contract.
- Text is created before any attachment upload. After an upload failure the composer freezes the saved content and retries against the same ticket and message, reconciling attachments first.
- Attachments: PNG, JPEG, WebP or PDF, five per content or reply, 10 MiB each. Images open in the shared `MediaViewer`; PDFs download. Revoke object URLs on unmount.
- Only the conversation scrolls; the shared `MessageComposer` stays in the bottom row. Composer labels come from the page.
- Leaving a draft uses the shared navigation confirmation. No push delivery and no invented sender names.
