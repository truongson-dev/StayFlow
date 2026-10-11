package com.diid.stayflow.agency.application.port.outbound

/** Puts console notices in an Agency inbox, inside the caller's transaction. */
fun interface AgencyInbox {
    /** [agencyId] now manages [count] hotels moved from [fromName]; only an Agency allowed to read clients hears it. */
    fun clientsTransferred(
        agencyId: String,
        eventId: String,
        fromName: String,
        count: Long,
    )
}
