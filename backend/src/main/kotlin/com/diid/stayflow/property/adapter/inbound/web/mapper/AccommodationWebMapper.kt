package com.diid.stayflow.property.adapter.inbound.web.mapper
import com.diid.stayflow.property.adapter.inbound.web.request.AccommodationRequest
import com.diid.stayflow.property.adapter.inbound.web.response.AccommodationOwnerResponse
import com.diid.stayflow.property.adapter.inbound.web.response.AccommodationResponse
import com.diid.stayflow.property.application.command.AccommodationDetails
import com.diid.stayflow.property.application.result.AccommodationOwnerResult
import com.diid.stayflow.property.application.result.AccommodationResult

class AccommodationWebMapper {
    fun toDetails(request: AccommodationRequest) =
        AccommodationDetails(request.name, request.code, request.type, request.address, request.hotline, request.email, request.timeZone)

    fun toResponse(result: AccommodationResult) =
        AccommodationResponse(
            result.id,
            result.ownerId,
            result.name,
            result.code,
            result.type,
            result.address,
            result.hotline,
            result.email,
            result.status,
            result.deletedAt,
            result.createdAt,
            result.updatedAt,
            result.agencyId,
            result.timeZone,
            result.pmsProfileId,
            result.owner?.let(::toOwnerResponse),
            result.usesExistingLogin,
        )

    fun toOwnerResponse(result: AccommodationOwnerResult) =
        AccommodationOwnerResponse(result.name, result.email, result.phone, result.active)
}
