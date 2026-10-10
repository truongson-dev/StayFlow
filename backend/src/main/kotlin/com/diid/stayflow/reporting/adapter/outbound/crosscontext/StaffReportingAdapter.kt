package com.diid.stayflow.reporting.adapter.outbound.crosscontext

import com.diid.stayflow.reporting.application.port.outbound.ReportingStaff
import com.diid.stayflow.staff.application.port.inbound.ReadStaffIdentityContextUseCase
import com.diid.stayflow.staff.application.query.ReadStaffIdentityContextQuery

class StaffReportingAdapter(
    private val staff: ReadStaffIdentityContextUseCase,
) : ReportingStaff {
    override fun names(
        accommodationId: String,
        staffIds: Set<String>,
    ): Map<String, String> =
        reportingContext {
            staffIds
                .mapNotNull { id -> staff.execute(ReadStaffIdentityContextQuery(accommodationId, id))?.let { id to it.name } }
                .toMap()
        }
}
