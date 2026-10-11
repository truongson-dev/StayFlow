package com.diid.stayflow.property.application.result
import com.diid.stayflow.property.domain.model.Accommodation
import java.time.Instant

data class AccommodationContextResult(
    val id: String,
    val ownerId: String,
    /** Display name; Authentication passes it to a guest only for the accommodation holding their reservation. */
    val name: String,
    val status: String,
    val deletedAt: Instant?,
    val agencyId: String? = null,
    val timeZone: String = Accommodation.DEFAULT_TIME_ZONE,
    val pmsProfileId: String = Accommodation.NATIVE_PMS_PROFILE_ID,
    /** Public contact details any member of the accommodation may see. */
    val address: String? = null,
    val hotline: String? = null,
) {
    /** StayFlow itself is the accommodation's PMS. */
    val native: Boolean get() = Accommodation.isNativePms(pmsProfileId)
}

/** PMS-mode gate and business time zone for contexts that only run when StayFlow is the accommodation's PMS. */
data class AccommodationPmsModeResult(
    val accommodationId: String,
    val ownerId: String,
    val status: String,
    val timeZone: String,
    val pmsProfileId: String,
    val native: Boolean,
)

/** Operational room facts for availability; statusCode is one of READY, OCCUPIED, DIRTY or MAINTENANCE. */
data class RoomAvailabilityFactResult(
    val roomId: String,
    val roomCode: String,
    val roomTypeId: String,
    val floorId: String,
    val isActive: Boolean,
    val statusCode: String,
    val createdAt: Instant = Instant.MIN,
    val capacityKnownFrom: Instant? = null,
    val activePeriods: List<RoomActivePeriodResult> = emptyList(),
)

/** A room's stay in MAINTENANCE; [endedAt] null while it lasts. */
data class RoomOutOfOrderFactResult(
    val roomId: String,
    val startedAt: Instant,
    val endedAt: Instant?,
)

data class RoomTypeFactResult(
    val id: String,
    val code: String,
    val name: String,
    val standardAdult: Int,
    val standardChildren: Int,
    val maxAdult: Int,
    val maxChildren: Int,
    val isActive: Boolean,
)

data class RoomContextResult(
    val id: String,
    val accommodationId: String,
    val isActive: Boolean,
    val code: String,
    val statusGeneration: Long = 0,
)

data class PropertyChallengeResult(
    val challengeId: String,
)

data class PropertyPage<T>(
    val items: List<T>,
    val page: Int,
    val size: Int,
    val hasNext: Boolean,
)

data class RoomActivePeriodResult(
    val startedAt: Instant,
    val endedAt: Instant?,
)

/** Every floor, room type and room of one accommodation (active or not) and the status a new room starts in. */
data class CatalogResult(
    val floors: List<FloorResult>,
    val roomTypes: List<RoomTypeResult>,
    val rooms: List<RoomResult>,
    /** The active READY status a new room is created in; null when the accommodation has none. */
    val readyRoomStatusId: String?,
)
