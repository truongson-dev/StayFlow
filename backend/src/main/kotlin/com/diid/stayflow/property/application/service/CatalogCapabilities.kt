package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.port.outbound.PropertyCapability
import com.diid.stayflow.property.domain.model.CatalogKind

internal enum class CatalogOperation {
    CREATE,
    READ,
    UPDATE,
    DELETE,
}

internal fun CatalogKind.capability(operation: CatalogOperation): PropertyCapability =
    when (this) {
        CatalogKind.FLOOR -> {
            when (operation) {
                CatalogOperation.CREATE -> PropertyCapability.FLOOR_CREATE
                CatalogOperation.READ -> PropertyCapability.FLOOR_READ
                CatalogOperation.UPDATE -> PropertyCapability.FLOOR_UPDATE
                CatalogOperation.DELETE -> PropertyCapability.FLOOR_DELETE
            }
        }

        CatalogKind.ROOM_TYPE -> {
            when (operation) {
                CatalogOperation.CREATE -> PropertyCapability.ROOM_TYPE_CREATE
                CatalogOperation.READ -> PropertyCapability.ROOM_TYPE_READ
                CatalogOperation.UPDATE -> PropertyCapability.ROOM_TYPE_UPDATE
                CatalogOperation.DELETE -> PropertyCapability.ROOM_TYPE_DELETE
            }
        }

        CatalogKind.ROOM_STATUS -> {
            when (operation) {
                CatalogOperation.CREATE -> PropertyCapability.ROOM_STATUS_CREATE
                CatalogOperation.READ -> PropertyCapability.ROOM_STATUS_READ
                CatalogOperation.UPDATE -> PropertyCapability.ROOM_STATUS_UPDATE
                CatalogOperation.DELETE -> PropertyCapability.ROOM_STATUS_DELETE
            }
        }

        CatalogKind.ROOM -> {
            when (operation) {
                CatalogOperation.CREATE -> PropertyCapability.ROOM_CREATE
                CatalogOperation.READ -> PropertyCapability.ROOM_READ
                CatalogOperation.UPDATE -> PropertyCapability.ROOM_UPDATE
                CatalogOperation.DELETE -> PropertyCapability.ROOM_DELETE
            }
        }
    }
