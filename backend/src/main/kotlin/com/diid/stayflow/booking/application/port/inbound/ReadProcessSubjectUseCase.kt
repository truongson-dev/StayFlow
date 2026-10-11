package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.query.ProcessSubjectQuery

/**
 * System read for analytic: whether the booking, booking room or stay a process case is about exists in its
 * accommodation, and for a guest session whether it is the guest's own. No actor; joins the caller's transaction and
 * locks nothing.
 */
fun interface ReadProcessSubjectUseCase {
    fun execute(query: ProcessSubjectQuery): Boolean
}
