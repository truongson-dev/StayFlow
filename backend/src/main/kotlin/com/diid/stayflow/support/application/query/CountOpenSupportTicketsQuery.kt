package com.diid.stayflow.support.application.query

data class CountOpenSupportTicketsQuery(
    val handlingParty: String? = null,
    /** Narrows the count to one hotel; the actor must still be allowed to list its tickets. */
    val accommodationId: String? = null,
)
