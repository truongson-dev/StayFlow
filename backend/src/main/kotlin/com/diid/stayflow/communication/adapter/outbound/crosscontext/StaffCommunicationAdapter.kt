package com.diid.stayflow.communication.adapter.outbound.crosscontext

import com.diid.stayflow.communication.application.port.outbound.CommunicationStaff
import com.diid.stayflow.communication.application.port.outbound.CommunicationStaffContext
import com.diid.stayflow.communication.domain.exception.CommunicationFailure
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.staff.application.port.inbound.ReadWorkShiftContextUseCase
import com.diid.stayflow.staff.application.query.ReadWorkShiftContextQuery
import com.diid.stayflow.staff.application.result.StaffContextException

class StaffCommunicationAdapter(
    private val shifts: ReadWorkShiftContextUseCase,
) : CommunicationStaff {
    override fun read(
        staffId: String,
        accommodationId: String,
    ): CommunicationStaffContext? =
        try {
            shifts.execute(ReadWorkShiftContextQuery(accommodationId, staffId))?.let {
                CommunicationStaffContext(it.startedAt, it.expectedEndAt, it.endedAt)
            }
        } catch (failure: StaffContextException) {
            val kind = runCatching { CommunicationFailureKind.valueOf(failure.kind) }.getOrDefault(CommunicationFailureKind.UNAVAILABLE)
            throw CommunicationFailure("COMMUNICATION_STAFF_${kind.name}", kind, "Staff context is unavailable")
        }
}
