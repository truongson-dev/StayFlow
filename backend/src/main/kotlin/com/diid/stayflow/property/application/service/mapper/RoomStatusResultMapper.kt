package com.diid.stayflow.property.application.service.mapper
import com.diid.stayflow.property.application.result.RoomStatusResult
import com.diid.stayflow.property.domain.model.RoomStatus

fun RoomStatus.toResult() = RoomStatusResult(id, accommodationId, code, name, description, sortOrder, isActive, createdAt, updatedAt)
