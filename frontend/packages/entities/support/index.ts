export * from './model/support.schema';
export * from './api/support-query';
export * from './api/attachments';
export { canReplyToTicket } from './model/support-policy';
export { supportCategoryLabels, supportPartyLabels, supportStatusLabels, type SupportParty } from './lib/support-copy';

export { matchesTicketSearch, type TicketSearchScope } from './lib/ticket-search';
