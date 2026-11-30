package com.diid.stayflow.guest.application.port.inbound

import com.diid.stayflow.guest.application.command.EnsureGuestProfileCommand
import com.diid.stayflow.guest.application.result.EnsuredGuestResult

/** System port for Booking: finds the profile by phone, then email, or creates one; joins the caller's transaction. */
fun interface EnsureGuestProfileUseCase {
    fun execute(command: EnsureGuestProfileCommand): EnsuredGuestResult
}
