package com.diid.stayflow.property.adapter.inbound.web.mapper
import com.diid.stayflow.property.adapter.inbound.web.request.RoomRequest
import com.diid.stayflow.property.adapter.inbound.web.response.RoomResponse
import com.diid.stayflow.property.application.command.RoomDetails
import com.diid.stayflow.property.application.result.RoomResult

class RoomWebMapper {
    fun toDetails(request: RoomRequest) =
        RoomDetails(
            request.code.orEmpty(),
            request.name,
            request.roomTypeId.orEmpty(),
            request.floorId.orEmpty(),
            request.roomStatusId.orEmpty(),
        )

    fun toResponse(result: RoomResult) =
        RoomResponse(
            result.id,
            result.accommodationId,
            result.code,
            result.name,
            result.roomTypeId,
            result.floorId,
            result.roomStatusId,
            result.isActive,
            result.createdAt,
            result.updatedAt,
        )
}
