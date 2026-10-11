package com.diid.stayflow.audit.domain.port.outbound

import com.diid.stayflow.audit.domain.model.AuditActorOption
import com.diid.stayflow.audit.domain.model.AuditEvent
import com.diid.stayflow.audit.domain.model.AuditFilter
import com.diid.stayflow.audit.domain.model.AuditRoomOption
import java.time.Instant

interface AuditEventRepository {
    fun append(event: AuditEvent)

    fun list(filter: AuditFilter): List<AuditEvent>

    fun find(
        accommodationId: String,
        id: String,
    ): AuditEvent?

    fun actions(accommodationId: String): List<String>

    fun actors(accommodationId: String): List<AuditActorOption>

    fun rooms(accommodationId: String): List<AuditRoomOption>

    fun firstRecordedAt(accommodationId: String): Instant?
}
