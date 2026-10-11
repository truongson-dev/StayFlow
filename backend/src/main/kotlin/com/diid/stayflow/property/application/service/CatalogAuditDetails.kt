package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.domain.model.CatalogResource
import com.diid.stayflow.property.domain.model.Floor
import com.diid.stayflow.property.domain.model.Room
import com.diid.stayflow.property.domain.model.RoomStatus
import com.diid.stayflow.property.domain.model.RoomType

/** Explicit non-sensitive catalog snapshot, never reflection or entity serialization. */
internal fun catalogAuditDetails(
    before: CatalogResource?,
    after: CatalogResource,
): Map<String, String> {
    fun fields(resource: CatalogResource): Map<String, String> =
        buildMap {
            put("code", resource.code)
            put("active", resource.isActive.toString())
            when (resource) {
                is Floor -> {
                    put("name", resource.name)
                    put("sortOrder", resource.sortOrder.toString())
                }

                is RoomType -> {
                    put("name", resource.name)
                    put("standardAdult", resource.standardAdult.toString())
                    put("standardChildren", resource.standardChildren.toString())
                    put("maxAdult", resource.maxAdult.toString())
                    put("maxChildren", resource.maxChildren.toString())
                }

                is Room -> {
                    put("name", resource.name.orEmpty())
                    put("floorId", resource.floorId)
                    put("roomTypeId", resource.roomTypeId)
                    put("roomStatusId", resource.roomStatusId)
                }

                is RoomStatus -> {
                    put("description", resource.description.orEmpty())
                    put("sortOrder", resource.sortOrder.toString())
                    put("name", resource.name)
                }
            }
        }
    return buildMap {
        put("code", after.code)
        before?.let { fields(it).forEach { (key, value) -> put("before.$key", value) } }
        fields(after).forEach { (key, value) -> put("after.$key", value) }
    }
}
