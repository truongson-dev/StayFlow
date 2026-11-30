package com.diid.stayflow.property.application.command

import com.diid.stayflow.property.domain.model.CatalogKind
import com.diid.stayflow.property.domain.model.PropertyActor

data class AccommodationDetails(
    val name: String,
    val code: String,
    val type: String,
    val address: String?,
    val hotline: String?,
    val email: String?,
    /** IANA region id; null keeps the stored zone on update and uses the default on create. */
    val timeZone: String? = null,
)

data class CustomerDetails(
    val name: String,
    val email: String,
    val phone: String?,
    val password: String,
)

data class CreateAccommodationCommand(
    val actor: PropertyActor,
    val details: AccommodationDetails,
    val customer: CustomerDetails? = null,
    val ownerId: String? = null,
)

data class UpdateAccommodationCommand(
    val actor: PropertyActor,
    val accommodationId: String,
    val details: AccommodationDetails,
)

data class AvailabilityCommand(
    val actor: PropertyActor,
    val accommodationId: String,
    val suspended: Boolean,
)

data class VerifiedAvailabilityCommand(
    val action: AvailabilityCommand,
    val challengeId: String,
    val code: String,
)

data class PmsProfileCommand(
    val actor: PropertyActor,
    val accommodationId: String,
    val profileId: String?,
)

data class VerifiedPmsProfileCommand(
    val action: PmsProfileCommand,
    val challengeId: String,
    val code: String,
)

data class DeleteResourceCommand(
    val actor: PropertyActor,
    val accommodationId: String,
    val kind: CatalogKind,
    val resourceId: String,
)

data class VerifiedDeleteResourceCommand(
    val action: DeleteResourceCommand,
    val challengeId: String,
    val code: String,
)

data class ActivateResourceCommand(
    val actor: PropertyActor,
    val accommodationId: String,
    val kind: CatalogKind,
    val resourceId: String,
)

/** Proof is optional: a login that already verified activation may omit both fields. */
data class VerifiedActivateResourceCommand(
    val action: ActivateResourceCommand,
    val challengeId: String?,
    val code: String?,
)

data class CreateResourceCommand<D : CatalogDetails>(
    val actor: PropertyActor,
    val accommodationId: String,
    val details: D,
)

data class UpdateResourceCommand<D : CatalogDetails>(
    val actor: PropertyActor,
    val accommodationId: String,
    val resourceId: String,
    val details: D,
)

sealed interface CatalogDetails {
    val kind: CatalogKind
}

data class FloorDetails(
    val code: String,
    val name: String,
    val sortOrder: Int = 0,
) : CatalogDetails {
    override val kind = CatalogKind.FLOOR
}

data class RoomTypeDetails(
    val code: String,
    val name: String,
    val standardAdult: Int,
    val standardChildren: Int,
    val maxAdult: Int,
    val maxChildren: Int,
) : CatalogDetails {
    override val kind = CatalogKind.ROOM_TYPE
}

data class RoomStatusDetails(
    val code: String,
    val name: String,
    val description: String?,
    val sortOrder: Int = 0,
) : CatalogDetails {
    override val kind = CatalogKind.ROOM_STATUS
}

data class RoomDetails(
    val code: String,
    val name: String?,
    val roomTypeId: String,
    val floorId: String,
    val roomStatusId: String,
) : CatalogDetails {
    override val kind = CatalogKind.ROOM
}
