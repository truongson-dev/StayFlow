package com.diid.stayflow.booking.application.port.outbound

interface ReservationUnitOfWork {
    fun <T> execute(block: () -> T): T

    /** Registration owns its transaction so a code collision can be retried after rollback. */
    fun <T> registrationAttempt(block: () -> T): T = execute(block)
}
