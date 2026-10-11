package com.diid.stayflow.staff.application.service

import com.diid.stayflow.staff.application.port.outbound.StaffAccommodation
import com.diid.stayflow.staff.application.port.outbound.StaffActor
import com.diid.stayflow.staff.application.port.outbound.StaffAuthorization
import com.diid.stayflow.staff.application.port.outbound.StaffIdentity
import com.diid.stayflow.staff.domain.exception.forbidden
import com.diid.stayflow.staff.domain.exception.missing

class StaffAccess(
    private val identities: StaffIdentity,
    private val authorization: StaffAuthorization,
    private val accommodations: StaffAccommodation,
) {
    fun actor(): StaffActor = identities.current().also { if (it.type !in setOf("OWNER", "STAFF")) forbidden() }

    fun scope(
        actor: StaffActor,
        scope: String,
    ) {
        val accommodation = accommodations.read(scope) ?: missing()
        if (!accommodation.available || (actor.type == "OWNER" && accommodation.ownerId != actor.id) ||
            (actor.type == "STAFF" && actor.accommodationId != scope)
        ) {
            forbidden()
        }
    }

    /** Name of the hotel a staff mail speaks of; the caller has already passed [scope]. */
    fun hotelName(scope: String): String = accommodations.read(scope)?.name ?: missing()

    fun require(
        actor: StaffActor,
        scope: String,
        permission: String,
        lock: Boolean = false,
    ) {
        scope(actor, scope)
        authorization.require(actor, scope, permission, lock)
    }

    fun lock(
        actor: StaffActor,
        targetStaffId: String? = null,
        scope: String? = null,
        emails: List<String> = emptyList(),
    ) {
        val actors = mutableListOf(actor)
        if (targetStaffId != null && scope != null &&
            !(actor.type == "STAFF" && actor.id == targetStaffId)
        ) {
            actors += StaffActor("STAFF", targetStaffId, scope)
        }
        identities.prepareLocks(actors, emails)
        actors
            .sortedWith(
                compareBy<StaffActor>({
                    if (it.type ==
                        "OWNER"
                    ) {
                        0
                    } else {
                        1
                    }
                }, { it.id }),
            ).forEach { if (!identities.lock(it) && it == actor) forbidden() }
    }
}
