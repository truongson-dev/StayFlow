package com.diid.stayflow.booking.application.port.inbound

/**
 * Scheduler job (contract 03 §3): HOLD bookings past `hold_expires_at` become CANCELLED with reason `HOLD_EXPIRED`,
 * their voucher is released and their folio cancelled without fee. One transaction per booking; returns how many
 * bookings expired.
 */
fun interface ExpireHoldBookingsUseCase {
    fun execute(): Int
}

/**
 * Scheduler job once the business day of the arrival closed (`businessDayClosesAt` the next morning): CONFIRMED bookings
 * with no room checked in become NO_SHOW, their voucher is released and their folio cancelled keeping the money paid;
 * rooms of a CHECKED_IN booking still PENDING become NO_SHOW and keep their share of it. One transaction per booking;
 * returns the count.
 */
fun interface MarkNoShowBookingsUseCase {
    fun execute(): Int
}
