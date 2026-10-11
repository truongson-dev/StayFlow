package com.diid.stayflow.support.application.port.outbound

enum class SupportAgencyNoticeKind {
    SUPPORT_TICKET_OPENED,
    SUPPORT_TICKET_TRANSFERRED,
    SUPPORT_TICKET_REPLIED,
    SUPPORT_TICKET_STATUS_CHANGED,
    TRIAL_REQUEST_SUBMITTED,
    TRIAL_REQUEST_RELEASED,
}

/**
 * A console notice about the ticket or trial request [targetId]. [accommodationId] names the hotel of a hotel ticket.
 * When [capability] is given, only Agencies holding its permission are notified.
 */
data class SupportAgencyNotice(
    val agencyIds: Set<String>,
    val eventId: String,
    val kind: SupportAgencyNoticeKind,
    val title: String,
    val body: String,
    val targetId: String,
    val accommodationId: String?,
    val capability: SupportCapability?,
    val params: Map<String, Any>,
)

/** Puts [notice] in each Agency console inbox, inside the caller's transaction; a repeated event id is not repeated. */
fun interface SupportAgencyInbox {
    fun notify(notice: SupportAgencyNotice)
}
