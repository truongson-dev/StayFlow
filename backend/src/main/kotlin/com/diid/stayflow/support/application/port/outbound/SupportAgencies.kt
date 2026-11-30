package com.diid.stayflow.support.application.port.outbound

/** Agency accounts as Support sees them. */
interface SupportAgencies {
    /** Display names keyed by id; unknown ids are absent. */
    fun names(ids: Set<String>): Map<String, String>

    /** Active Agencies to reach by mail, limited to [ids] when given; inactive or unknown ones are absent. */
    fun contacts(ids: Set<String>?): List<SupportAgencyContact>
}

data class SupportAgencyContact(
    val id: String,
    val name: String,
    val email: String,
    val phone: String?,
)
