package com.diid.stayflow.property.application.service.mapper

import com.diid.stayflow.property.application.command.FloorDetails
import com.diid.stayflow.property.application.command.RoomDetails
import com.diid.stayflow.property.application.command.RoomStatusDetails
import com.diid.stayflow.property.application.command.RoomTypeDetails
import com.diid.stayflow.property.domain.exception.invalid
import com.diid.stayflow.property.domain.model.Floor
import com.diid.stayflow.property.domain.model.Room
import com.diid.stayflow.property.domain.model.RoomStatus
import com.diid.stayflow.property.domain.model.RoomType
import java.time.Instant

/** Typed creation and transitions keep lifecycle state inside each aggregate. */
internal fun FloorDetails.toResource(
    id: String,
    scope: String,
    now: Instant,
) = Floor.create(id, scope, code, name, sortOrder, now)

internal fun FloorDetails.changeResource(
    before: Floor,
    now: Instant,
) = before.changeDetails(code, name, sortOrder, now)

internal fun RoomTypeDetails.toResource(
    id: String,
    scope: String,
    now: Instant,
) = RoomType.create(id, scope, code, name, standardAdult, standardChildren, maxAdult, maxChildren, now)

internal fun RoomTypeDetails.changeResource(
    before: RoomType,
    now: Instant,
) = before.changeDetails(code, name, standardAdult, standardChildren, maxAdult, maxChildren, now)

internal fun RoomStatusDetails.toResource(
    id: String,
    scope: String,
    now: Instant,
) = RoomStatus.create(id, scope, code, name, description, sortOrder, now)

internal fun RoomStatusDetails.changeResource(
    before: RoomStatus,
    now: Instant,
) = before.changeDetails(code, name, description, sortOrder, now)

/** Runs after authorization; names the first blank field like request binding does. */
internal fun RoomDetails.toResource(
    id: String,
    scope: String,
    now: Instant,
): Room {
    listOf("code" to code, "roomTypeId" to roomTypeId, "floorId" to floorId, "roomStatusId" to roomStatusId)
        .firstOrNull { it.second.isBlank() }
        ?.let { invalid("Invalid property input", params = mapOf("field" to it.first)) }
    return Room.create(id, scope, code, name, roomTypeId, floorId, roomStatusId, now)
}

internal fun RoomDetails.changeResource(
    before: Room,
    now: Instant,
) = before.changeDetails(code, name, roomTypeId, floorId, roomStatusId, now)
