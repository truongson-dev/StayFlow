package com.diid.stayflow.support.domain.model

enum class HandlingParty {
    AGENCY,
    ADMIN,
    ;

    companion object {
        /**
         * Who handles a new hotel ticket first, whatever its category: the hotel's Agency, or Admin when the hotel has
         * none. The Agency may later transfer the ticket to Admin.
         */
        fun firstFor(agencyId: String?) = if (agencyId == null) ADMIN else AGENCY
    }
}
