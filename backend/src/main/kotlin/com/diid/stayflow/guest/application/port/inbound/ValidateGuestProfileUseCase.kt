package com.diid.stayflow.guest.application.port.inbound

import com.diid.stayflow.guest.application.command.EnsureGuestProfileCommand
import com.diid.stayflow.guest.application.result.EnsuredGuestResult

/** Validate a proposed contact and collisions without creating or updating a shared profile. */
fun interface ValidateGuestProfileUseCase {
    fun validate(command: EnsureGuestProfileCommand): EnsuredGuestResult?
}
