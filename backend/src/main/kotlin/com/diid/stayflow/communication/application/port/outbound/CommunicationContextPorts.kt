package com.diid.stayflow.communication.application.port.outbound

import com.diid.stayflow.communication.domain.model.CommunicationActor
import java.time.Instant

fun interface CommunicationActorContext {
    fun active(actor: CommunicationActor): Boolean
}

data class CommunicationPropertyContext(
    val ownerId: String,
    val active: Boolean,
)

interface CommunicationProperty {
    fun read(accommodationId: String): CommunicationPropertyContext?

    fun roomActiveIn(
        roomId: String,
        accommodationId: String,
    ): Boolean
}

data class CommunicationGuestContext(
    val roomId: String,
    val expiresAt: Instant,
)

fun interface CommunicationReservation {
    fun read(reservationId: String): CommunicationGuestContext?
}

data class CommunicationStaffContext(
    val startedAt: Instant,
    val expectedEndAt: Instant,
    val endedAt: Instant?,
)

fun interface CommunicationRoles {
    fun read(
        staffId: String,
        accommodationId: String,
    ): Set<String>
}

/** Whether [actor] holds tenant-wide authority over a hotel: its Owner, or one of its managers. */
fun interface CommunicationTenantAdministration {
    fun isAdministrator(
        actor: CommunicationActor,
        accommodationId: String,
    ): Boolean
}

fun interface CommunicationStaff {
    fun read(
        staffId: String,
        accommodationId: String,
    ): CommunicationStaffContext?
}

fun interface CommunicationCapabilities {
    fun require(
        actor: CommunicationActor,
        accommodationId: String,
        capability: String,
        lock: Boolean,
    )
}
