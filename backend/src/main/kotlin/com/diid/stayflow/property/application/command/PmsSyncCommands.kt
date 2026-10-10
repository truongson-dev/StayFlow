package com.diid.stayflow.property.application.command

import com.diid.stayflow.property.domain.model.PropertyActor

data class PmsSyncScope(
    val actor: PropertyActor,
    val accommodationId: String,
)

data class SyncPmsHotelCommand(
    val scope: PmsSyncScope,
    val name: String?,
    val code: String?,
    val type: String?,
    val address: String?,
    val hotline: String?,
    val email: String?,
)

data class PmsRoomTypeInput(
    val code: String?,
    val name: String,
    val standardAdult: Int,
    val standardChildren: Int,
    val maxAdult: Int,
    val maxChildren: Int,
)

data class SyncPmsRoomTypesCommand(
    val scope: PmsSyncScope,
    val items: List<PmsRoomTypeInput>,
)

data class PmsRoomInput(
    val code: String?,
    val name: String,
    val type: String,
    val floor: String?,
    /** A new room's status; absent means unknown and the room starts DIRTY. Ignored for an existing room. */
    val status: String?,
)

/**
 * The rooms of a whole catalog reading, imported last: it stamps the hotel's catalog sync with [currency], the currency
 * the PMS showed (VND, OTHER or UNKNOWN; absent is UNKNOWN).
 */
data class SyncPmsRoomsCommand(
    val scope: PmsSyncScope,
    val items: List<PmsRoomInput>,
    val currency: String? = null,
)

data class PmsStayInput(
    val accountId: String,
    val bookingId: String,
    val roomStayId: String,
)

data class PmsRoomStatusInput(
    val roomName: String,
    val status: String,
    val stay: PmsStayInput? = null,
)

data class ReconcilePmsRoomStatusesCommand(
    val scope: PmsSyncScope,
    val items: List<PmsRoomStatusInput>,
)
