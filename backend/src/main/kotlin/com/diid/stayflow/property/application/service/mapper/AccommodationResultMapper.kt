package com.diid.stayflow.property.application.service.mapper
import com.diid.stayflow.property.application.result.AccommodationResult
import com.diid.stayflow.property.domain.model.Accommodation

fun Accommodation.toResult() =
    AccommodationResult(
        id,
        ownerId,
        name,
        code,
        type,
        address,
        hotline,
        email,
        status,
        deletedAt,
        createdAt,
        updatedAt,
        agencyId,
        timeZone,
        pmsProfileId,
    )
