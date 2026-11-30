package com.diid.stayflow.analytic.adapter.outbound.crosscontext

import com.diid.stayflow.analytic.application.port.outbound.AnalyticCaseSubjects
import com.diid.stayflow.analytic.domain.model.ProcessCaseReference
import com.diid.stayflow.analytic.domain.model.ProcessCaseReferenceType
import com.diid.stayflow.booking.application.port.inbound.ReadProcessSubjectUseCase
import com.diid.stayflow.booking.application.query.ProcessSubjectKind
import com.diid.stayflow.booking.application.query.ProcessSubjectQuery

class BookingAnalyticSubjectAdapter(
    private val subjects: ReadProcessSubjectUseCase,
) : AnalyticCaseSubjects {
    override fun exists(
        accommodationId: String,
        subject: ProcessCaseReference,
        ofStay: String?,
    ): Boolean {
        val kind =
            when (subject.type) {
                ProcessCaseReferenceType.BOOKING -> ProcessSubjectKind.BOOKING
                ProcessCaseReferenceType.BOOKING_ROOM -> ProcessSubjectKind.BOOKING_ROOM
                ProcessCaseReferenceType.RESERVATION -> ProcessSubjectKind.RESERVATION
                else -> return false
            }
        return subjects.execute(ProcessSubjectQuery(accommodationId, kind, subject.id, ofStay))
    }
}
