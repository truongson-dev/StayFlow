package com.diid.stayflow.property.application.service.mapper
import com.diid.stayflow.property.application.result.RoomTypeResult
import com.diid.stayflow.property.domain.model.RoomType

fun RoomType.toResult() =
    RoomTypeResult(id, accommodationId, code, name, standardAdult, standardChildren, maxAdult, maxChildren, isActive, createdAt, updatedAt)
