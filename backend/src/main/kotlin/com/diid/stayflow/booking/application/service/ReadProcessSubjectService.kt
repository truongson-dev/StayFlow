package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ReadProcessSubjectUseCase
import com.diid.stayflow.booking.application.port.outbound.ProcessSubjectReader
import com.diid.stayflow.booking.application.query.ProcessSubjectQuery

class ReadProcessSubjectService(
    private val subjects: ProcessSubjectReader,
) : ReadProcessSubjectUseCase {
    override fun execute(query: ProcessSubjectQuery) =
        query.accommodationId.isNotBlank() && query.id.isNotBlank() && query.stayId?.isBlank() != true && subjects.exists(query)
}
