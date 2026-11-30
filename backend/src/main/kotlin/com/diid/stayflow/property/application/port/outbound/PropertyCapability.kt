package com.diid.stayflow.property.application.port.outbound

/** Capabilities required by Property workflows, independent of the provider's permission catalog codes. */
enum class PropertyCapability {
    TENANT_ADMINISTER,
    ACCOMMODATION_CREATE,
    ACCOMMODATION_READ,
    ACCOMMODATION_UPDATE,
    ACCOMMODATION_SUSPEND,
    ACCOMMODATION_RESUME,
    FLOOR_CREATE,
    FLOOR_READ,
    FLOOR_UPDATE,
    FLOOR_DELETE,
    ROOM_TYPE_CREATE,
    ROOM_TYPE_READ,
    ROOM_TYPE_UPDATE,
    ROOM_TYPE_DELETE,
    ROOM_STATUS_CREATE,
    ROOM_STATUS_READ,
    ROOM_STATUS_UPDATE,
    ROOM_STATUS_DELETE,
    ROOM_CREATE,
    ROOM_READ,
    ROOM_UPDATE,
    ROOM_DELETE,
    PMS_SYNC_ONBOARD,
    PMS_SYNC_REALTIME,
}
