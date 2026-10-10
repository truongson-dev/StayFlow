package com.diid.stayflow.property.adapter.inbound.web.mapper
import com.diid.stayflow.property.adapter.inbound.web.request.FloorRequest
import com.diid.stayflow.property.adapter.inbound.web.response.FloorResponse
import com.diid.stayflow.property.application.command.FloorDetails
import com.diid.stayflow.property.application.result.FloorResult

class FloorWebMapper {
    fun toDetails(request: FloorRequest) = FloorDetails(request.code, request.name, request.sortOrder)

    fun toResponse(result: FloorResult) =
        FloorResponse(
            result.id,
            result.accommodationId,
            result.code,
            result.name,
            result.sortOrder,
            result.isActive,
            result.createdAt,
            result.updatedAt,
        )
}
