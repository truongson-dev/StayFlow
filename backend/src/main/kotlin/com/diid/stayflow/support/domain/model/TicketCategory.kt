package com.diid.stayflow.support.domain.model

/** What a ticket is about. The category never decides who handles it: see [HandlingParty.firstFor]. */
enum class TicketCategory {
    BUG,
    TECHNICAL,
    USAGE,
    FEEDBACK,
    OTHER,
    SUGGESTION,
    SUPPORT,
    ;

    companion object {
        /** Categories a hotel (Owner or Staff) may raise. */
        val HOTEL = setOf(BUG, TECHNICAL, USAGE, FEEDBACK, OTHER)

        /** Categories an Agency may raise to Admin. */
        val AGENCY = setOf(BUG, FEEDBACK, SUGGESTION, SUPPORT)
    }
}
