package com.diid.stayflow.support.application.port.outbound

data class SupportAccommodation(
    val id: String,
    val ownerId: String,
    val agencyId: String?,
    val deleted: Boolean,
    /** IANA zone whose calendar year numbers the hotel's ticket codes. */
    val timeZone: String,
    /** Display name, shown to the Agency a ticket of this hotel is handed to. */
    val name: String,
)

interface SupportAccommodations {
    fun ownedIds(
        ownerId: String?,
        agencyId: String?,
    ): Set<String>

    fun read(
        id: String,
        lock: Boolean = false,
    ): SupportAccommodation?
}
