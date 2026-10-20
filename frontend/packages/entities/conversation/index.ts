export { channelSchema, channelPageSchema, messageSchema } from './model/conversation';
export type { Channel, ChannelPage, Message, ChannelPageInput, MessagePageInput } from './model/conversation';
export { createConversationApi, conversationPath, messageAttachmentPath } from './api/conversation-api';
export {
  conversationKeys,
  channelsQueryOptions,
  channelQueryOptions,
  messagesQueryOptions,
} from './api/conversation-query';
export { channelFeedQueryOptions, latestMessagesQueryOptions } from './api/conversation-query';
export { createConversationSubscription } from './api/conversation-stream';
export type { ConversationSubscriptionDependencies } from './api/conversation-stream';
export { messageHistoryQueryOptions } from './api/message-history-query';
export {
  channelMembershipSchema,
  channelMembershipPath,
  channelMembershipQueryOptions,
} from './api/channel-membership-query';
export { targetMessageQueryOptions } from './api/target-message-query';
export { getMessageSenderLabel } from './lib/message-sender-label';
export { isInternalChannel } from './lib/internal-channel';

export { agencyMessageSchema, agencyConversationSchema, agencyConversationMessages } from './model/agency-conversation';
export type { AgencyMessage, AgencyConversation } from './model/agency-conversation';
export {
  agencyConversationPath,
  agencyConversationKey,
  agencyConversationQueryOptions,
  downloadAgencyAttachment,
} from './api/agency-conversation-query';
export {
  validateMessageFiles,
  messageMediaPolicy,
  MessageFileError,
  type MessageFileProblem,
} from './lib/message-files';

export { createAgencyConversationSubscription } from './api/conversation-stream';
