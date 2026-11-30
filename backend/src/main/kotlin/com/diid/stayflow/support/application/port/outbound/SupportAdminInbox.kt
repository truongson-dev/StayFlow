package com.diid.stayflow.support.application.port.outbound

enum class SupportAdminNoticeKind {
    SUPPORT_TICKET_OPENED,
    SUPPORT_TICKET_TRANSFERRED,
    SUPPORT_TICKET_REPLIED,
}

/** A console notice about the ticket [ticketId]. [accommodationId] names the hotel of a hotel ticket and is null for an Agency's own. */
data class SupportAdminNotice(
    val adminIds: Set<String>,
    val eventId: String,
    val kind: SupportAdminNoticeKind,
    val title: String,
    val body: String,
    val ticketId: String,
    val accommodationId: String?,
    val params: Map<String, Any>,
)

/** Puts [notice] in each Admin console inbox, inside the caller's transaction; a repeated event id is not repeated. */
fun interface SupportAdminInbox {
    fun notify(notice: SupportAdminNotice)
}
