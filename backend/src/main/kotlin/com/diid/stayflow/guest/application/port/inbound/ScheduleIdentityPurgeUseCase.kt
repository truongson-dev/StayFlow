package com.diid.stayflow.guest.application.port.inbound

import com.diid.stayflow.guest.application.command.ScheduleIdentityPurgeCommand

/**
 * System port for Booking checkout and closure: no actor, joins the caller's transaction. Queues the booking's
 * identities, their linked profiles and the booker for purge `purgeAfterCheckoutHours` after
 * [ScheduleIdentityPurgeCommand.closedAt] (later for data another open booking still needs, or while a no-show can still
 * be reinstated) and returns how many identities the booking has.
 */
fun interface ScheduleIdentityPurgeUseCase {
    fun execute(command: ScheduleIdentityPurgeCommand): Int
}
