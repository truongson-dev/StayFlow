package com.diid.stayflow.notification.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.port.inbound.ReadActorContextUseCase
import com.diid.stayflow.authentication.application.query.ReadActorContextQuery
import com.diid.stayflow.authorization.application.port.inbound.ReadStaffAccessUseCase
import com.diid.stayflow.authorization.application.query.ReadStaffAccessQuery
import com.diid.stayflow.notification.application.port.outbound.NotificationAccessContext
import com.diid.stayflow.notification.application.port.outbound.NotificationAccessFacts
import com.diid.stayflow.notification.domain.exception.NotificationFailure
import com.diid.stayflow.notification.domain.exception.NotificationFailureKind
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.staff.application.port.inbound.ReadWorkShiftContextUseCase
import com.diid.stayflow.staff.application.query.ReadWorkShiftContextQuery

class NotificationAccessContextAdapter(
    private val actors: ReadActorContextUseCase,
    private val properties: ReadAccommodationContextUseCase,
    private val shifts: ReadWorkShiftContextUseCase,
    private val access: ReadStaffAccessUseCase,
) : NotificationAccessContext {
    override fun read(
        staffId: String,
        accommodationId: String,
    ): NotificationAccessFacts =
        try {
            val actor = actors.execute(ReadActorContextQuery("STAFF", staffId, accommodationId))
            val property = properties.execute(accommodationId)
            val shift = shifts.execute(ReadWorkShiftContextQuery(accommodationId, staffId))
            val snapshot = access.execute(ReadStaffAccessQuery(staffId, accommodationId))
            val roles = snapshot?.roleCodes.orEmpty()
            NotificationAccessFacts(
                actor?.active == true && snapshot != null,
                property != null && property.status == "active" && property.deletedAt == null,
                "manager" in roles,
                shift?.startedAt,
                shift?.expectedEndAt,
                shift?.endedAt,
            )
        } catch (_: RuntimeException) {
            throw NotificationFailure(
                "NOTIFICATION_CONTEXT_UNAVAILABLE",
                NotificationFailureKind.UNAVAILABLE,
                "Staff access is unavailable",
            )
        }
}
