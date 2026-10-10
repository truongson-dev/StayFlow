package com.diid.stayflow.agency.application.query

/** Active Agencies, limited to [ids] when given; null asks for every active Agency. */
data class ReadAgencyContactsQuery(
    val ids: Set<String>? = null,
)
