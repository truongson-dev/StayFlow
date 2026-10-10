package com.diid.stayflow.communication.application.port.outbound

data class CommunicationProfile(
    val name: String,
    val active: Boolean,
)

fun interface CommunicationProfiles {
    fun read(
        accommodationId: String,
        staffId: String,
    ): CommunicationProfile?

    fun readOwner(ownerId: String): CommunicationProfile? = null
}
