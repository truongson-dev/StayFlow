package com.diid.stayflow.property.adapter.inbound.web.mapper
import com.diid.stayflow.property.adapter.inbound.web.request.RoomStatusRequest
import com.diid.stayflow.property.adapter.inbound.web.response.RoomStatusResponse
import com.diid.stayflow.property.application.command.RoomStatusDetails
import com.diid.stayflow.property.application.result.RoomStatusResult

class RoomStatusWebMapper {
    fun toDetails(request: RoomStatusRequest) = RoomStatusDetails(request.code, request.name, request.description, request.sortOrder)

    fun toResponse(result: RoomStatusResult) =
        RoomStatusResponse(
            result.id,
            result.accommodationId,
            result.code,
            result.name,
            result.description,
            result.sortOrder,
            result.isActive,
            result.createdAt,
            result.updatedAt,
        )
}
