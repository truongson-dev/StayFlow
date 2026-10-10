package com.diid.stayflow.billing.application.port.inbound

import com.diid.stayflow.billing.application.command.ReplaceCheckoutChargesCommand
import com.diid.stayflow.billing.application.result.FolioBalanceResult

/**
 * System write for booking checkout: replaces the checkout's EXTRA lines and its late check-out SURCHARGE as a set
 * while the folio is OPEN (`BILLING_FOLIO_CLOSED`), so a re-recorded checkout never charges twice.
 */
fun interface ReplaceCheckoutChargesUseCase {
    fun execute(command: ReplaceCheckoutChargesCommand): FolioBalanceResult
}
