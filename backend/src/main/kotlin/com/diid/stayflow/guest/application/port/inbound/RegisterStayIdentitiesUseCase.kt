package com.diid.stayflow.guest.application.port.inbound

import com.diid.stayflow.guest.application.command.RegisterStayIdentitiesCommand
import com.diid.stayflow.guest.application.result.RegisteredIdentityResult

/**
 * System port for Booking check-in: no actor, joins the caller's transaction. Creates or re-seals identities,
 * binds them to the booking (clearing any scheduled purge) and merges people sharing a document.
 */
fun interface RegisterStayIdentitiesUseCase {
    fun execute(command: RegisterStayIdentitiesCommand): List<RegisteredIdentityResult>
}
