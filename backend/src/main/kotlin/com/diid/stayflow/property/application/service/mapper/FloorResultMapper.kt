package com.diid.stayflow.property.application.service.mapper
import com.diid.stayflow.property.application.result.FloorResult
import com.diid.stayflow.property.domain.model.Floor

fun Floor.toResult() = FloorResult(id, accommodationId, code, name, sortOrder, isActive, createdAt, updatedAt)
