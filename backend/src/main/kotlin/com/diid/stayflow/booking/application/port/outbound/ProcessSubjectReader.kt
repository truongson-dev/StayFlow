package com.diid.stayflow.booking.application.port.outbound

import com.diid.stayflow.booking.application.query.ProcessSubjectQuery

/** Read-only existence of the records a process case is about, always filtered by accommodation. */
fun interface ProcessSubjectReader {
    fun exists(query: ProcessSubjectQuery): Boolean
}
