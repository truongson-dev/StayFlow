package com.diid.stayflow.billing.application.port.inbound

import com.diid.stayflow.billing.application.command.ReverseCheckInChargesCommand
import com.diid.stayflow.billing.application.result.ReversedCheckInChargesResult

/**
 * System write for booking, which authorizes a reversed check-in; joins its transaction under the folio lock. When
 * nothing was posted or paid since the check-in, the room's own early check-in surcharge leaves the folio; otherwise
 * nothing changes and the result counts what stops the reversal.
 */
fun interface ReverseCheckInChargesUseCase {
    fun execute(command: ReverseCheckInChargesCommand): ReversedCheckInChargesResult
}
