package com.diid.stayflow.support.application.port.outbound

enum class SupportOwnerNoticeKind {
    SUPPORT_TICKET_REPLIED,
    SUPPORT_TICKET_STATUS_CHANGED,
}

/** A console notice for the Owner of [accommodationId] about their hotel's ticket [ticketId]. Mail is never sent to the Owner. */
data class SupportOwnerNotice(
    val ownerId: String,
    val accommodationId: String,
    val ticketId: String,
    val eventId: String,
    val kind: SupportOwnerNoticeKind,
    val title: String,
    val body: String,
    val params: Map<String, Any>,
)

/** Puts [notice] in the Owner's console inbox, inside the caller's transaction; a repeated event id is not repeated. */
fun interface SupportOwnerInbox {
    fun notify(notice: SupportOwnerNotice)
}
