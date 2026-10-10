package com.diid.stayflow.property.adapter.inbound.web.mapper
import com.diid.stayflow.property.adapter.inbound.web.request.RoomTypeRequest
import com.diid.stayflow.property.adapter.inbound.web.response.RoomTypeResponse
import com.diid.stayflow.property.application.command.RoomTypeDetails
import com.diid.stayflow.property.application.result.RoomTypeResult

class RoomTypeWebMapper {
    fun toDetails(request: RoomTypeRequest) =
        RoomTypeDetails(
            request.code,
            request.name,
            requireNotNull(request.standardAdult),
            requireNotNull(request.standardChildren),
            requireNotNull(request.maxAdult),
            requireNotNull(request.maxChildren),
        )

    fun toResponse(result: RoomTypeResult) =
        RoomTypeResponse(
            result.id,
            result.accommodationId,
            result.code,
            result.name,
            result.standardAdult,
            result.standardChildren,
            result.maxAdult,
            result.maxChildren,
            result.isActive,
            result.createdAt,
            result.updatedAt,
        )
}
