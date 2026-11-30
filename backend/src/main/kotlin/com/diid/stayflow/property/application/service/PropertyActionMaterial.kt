package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.command.ActivateResourceCommand
import com.diid.stayflow.property.application.command.AvailabilityCommand
import com.diid.stayflow.property.application.command.DeleteResourceCommand
import com.diid.stayflow.property.application.command.PmsProfileCommand
import com.diid.stayflow.property.application.port.outbound.PropertyVerificationAction
import com.diid.stayflow.property.domain.model.Accommodation
import com.diid.stayflow.property.domain.model.CatalogKind
import com.diid.stayflow.property.domain.model.CatalogResource
import com.diid.stayflow.property.domain.model.Floor
import com.diid.stayflow.property.domain.model.PropertyActor
import com.diid.stayflow.property.domain.model.PropertyActorKind
import com.diid.stayflow.property.domain.model.Room
import com.diid.stayflow.property.domain.model.RoomStatus
import com.diid.stayflow.property.domain.model.RoomType

/** Length-prefix encoding distinguishes null, empty strings and embedded separators without client-provided snapshots. */
class PropertyActionMaterial {
    private fun encode(values: List<Any?>) = values.joinToString("") { value -> value?.toString()?.let { "${it.length}:$it" } ?: "-1:" }

    private fun actorCode(kind: PropertyActorKind): String =
        when (kind) {
            PropertyActorKind.ADMIN -> "ADMIN"
            PropertyActorKind.OWNER -> "OWNER"
            PropertyActorKind.AGENCY -> "AGENCY"
            PropertyActorKind.STAFF -> "STAFF"
            PropertyActorKind.GUEST -> "GUEST"
        }

    private fun state(a: Accommodation) =
        listOf(a.id, a.ownerId, a.name, a.code, a.type, a.address, a.hotline, a.email, a.status, a.deletedAt, a.createdAt, a.updatedAt)

    fun availability(
        command: AvailabilityCommand,
        a: Accommodation,
    ) = PropertyVerificationAction(
        if (command.suspended) "property.accommodation.suspend" else "property.accommodation.resume",
        command.accommodationId,
        encode(
            listOf(
                "property-availability-v1",
                actorCode(command.actor.kind),
                command.actor.id,
                command.actor.accommodationId,
                command.accommodationId,
                command.suspended,
            ) +
                state(a),
        ),
    )

    /** Binds the requested profile and the current one, so an OTP never switches a mode it was not issued for. */
    fun pmsProfile(
        command: PmsProfileCommand,
        a: Accommodation,
    ) = PropertyVerificationAction(
        "property.accommodation.change-pms",
        command.accommodationId,
        encode(
            listOf(
                "property-pms-profile-v1",
                actorCode(command.actor.kind),
                command.actor.id,
                command.actor.accommodationId,
                command.accommodationId,
                command.profileId,
            ) +
                state(a) +
                listOf(a.timeZone, a.pmsProfileId),
        ),
    )

    private fun details(resource: CatalogResource): List<Any?> =
        when (resource) {
            is Floor -> listOf(resource.name, resource.sortOrder)
            is RoomType -> listOf(resource.name, resource.standardAdult, resource.standardChildren, resource.maxAdult, resource.maxChildren)
            is RoomStatus -> listOf(resource.name, resource.description, resource.sortOrder)
            is Room -> listOf(resource.name, resource.roomTypeId, resource.floorId, resource.roomStatusId)
        }

    private fun lifecycle(
        prefix: String,
        actor: PropertyActor,
        accommodationId: String,
        kind: CatalogKind,
        resourceId: String,
        a: Accommodation,
        resource: CatalogResource,
    ) = encode(
        listOf(prefix, actorCode(actor.kind), actor.id, actor.accommodationId, accommodationId, kind.name, resourceId) + state(a) +
            listOf(resource.code, resource.isActive, resource.createdAt, resource.updatedAt) +
            details(resource),
    )

    fun deletion(
        command: DeleteResourceCommand,
        a: Accommodation,
        resource: CatalogResource,
    ) = PropertyVerificationAction(
        "property.${command.kind.name.lowercase()}.delete",
        command.resourceId,
        lifecycle("property-delete-v1", command.actor, command.accommodationId, command.kind, command.resourceId, a, resource),
    )

    fun activation(
        command: ActivateResourceCommand,
        a: Accommodation,
        resource: CatalogResource,
    ) = PropertyVerificationAction(
        "property.${command.kind.name.lowercase()}.activate",
        command.resourceId,
        lifecycle("property-activate-v1", command.actor, command.accommodationId, command.kind, command.resourceId, a, resource),
    )
}
