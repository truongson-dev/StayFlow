# Mobile channels

Channel list and channel/task conversation with voice controls.

## Public API

- `ChannelsPage`, `ChannelPage` (see `index.ts`).

## Rules

- App bootstrap `ChannelConversation` wraps channel and task chat, checks membership and calls `features/manage-channel-membership`; the page exposes no join/leave preference and reconciles membership while foregrounded.
- Opening a radio channel joins it automatically; the header only offers leaving. Each join re-checks permissions in the voice feature.
- Channel and task messages share the `@di/ui` compact chat components (`CompactChatMessage`, `MobileChatText`, `MobileChatComposer`, `MobileChatHeader`).
- Opening a channel pins the view to the newest message (`lib/bottom-pin.ts`); task chat and notification-targeted messages do not pin.
- Attachments are validated with `entities/conversation` and `features/send-message`; a failed send keeps the draft, files and client message ID so retry resubmits the whole set. Send errors use the toast, only file validation is inline.
- Chat media loads with the attachment widget's `autoLoad`; videos play only on tap.
- Browser evidence for this page: `tooling/verification/mobile-chat-browser.test.mjs` (synthetic HTTP and native surfaces).
