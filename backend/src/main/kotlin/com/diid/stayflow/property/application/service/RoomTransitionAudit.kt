package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.port.outbound.PropertyAudit
import com.diid.stayflow.property.application.port.outbound.PropertyAuditEvent
import com.diid.stayflow.property.domain.model.Room

/** Automatic room effects keep their own actor; never attribute them to a guessed staff member. */
internal fun PropertyAudit.recordRoomTransition(
    before: Room,
    after: Room,
    beforeCode: String?,
    afterCode: String,
    cause: String,
) {
    if (before.roomStatusId == after.roomStatusId) return
    record(
        PropertyAuditEvent(
            after.accommodationId,
            "property.room.operational_status",
            "SYSTEM",
            null,
            "room",
            after.id,
            after.updatedAt,
            changes = mapOf("status" to mapOf("before" to beforeCode, "after" to afterCode)),
            details = mapOf("code" to after.code, "source" to cause),
        ),
    )
}
