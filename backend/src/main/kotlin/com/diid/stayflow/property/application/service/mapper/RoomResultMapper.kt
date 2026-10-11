package com.diid.stayflow.property.application.service.mapper
import com.diid.stayflow.property.application.result.RoomResult
import com.diid.stayflow.property.domain.model.Room

fun Room.toResult() = RoomResult(id, accommodationId, code, name, roomTypeId, floorId, roomStatusId, isActive, createdAt, updatedAt)
