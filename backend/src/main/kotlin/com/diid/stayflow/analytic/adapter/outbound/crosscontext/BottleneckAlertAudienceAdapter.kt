package com.diid.stayflow.analytic.adapter.outbound.crosscontext

import com.diid.stayflow.analytic.application.port.outbound.BottleneckAlertAudience
import com.diid.stayflow.analytic.application.port.outbound.BottleneckAlertRecipients
import com.diid.stayflow.analytic.domain.exception.AnalyticFailure
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.authorization.application.port.inbound.ListPermissionHoldersUseCase
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.staff.application.port.inbound.ReadStaffIdentityContextUseCase
import com.diid.stayflow.staff.application.query.ReadStaffIdentityContextQuery

/** Shifts are deliberately not read: whoever monitors processes hears about a bottleneck on or off duty. */
class BottleneckAlertAudienceAdapter(
    private val properties: ReadAccommodationContextUseCase,
    private val holders: ListPermissionHoldersUseCase,
    private val staff: ReadStaffIdentityContextUseCase,
) : BottleneckAlertAudience {
    override fun of(
        accommodationId: String,
        permission: String,
    ): BottleneckAlertRecipients? =
        try {
            properties.execute(accommodationId)?.takeIf { it.deletedAt == null }?.let { property ->
                BottleneckAlertRecipients(
                    property.ownerId,
                    holders
                        .execute(accommodationId, permission)
                        .filter { staff.execute(ReadStaffIdentityContextQuery(accommodationId, it))?.active == true }
                        .toSet(),
                )
            }
        } catch (_: RuntimeException) {
            throw AnalyticFailure("ANALYTIC_CONTEXT_UNAVAILABLE", AnalyticFailureKind.UNAVAILABLE, "Alert recipients are unavailable")
        }
}
