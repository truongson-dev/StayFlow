package com.diid.stayflow.billing.application.port.inbound

import com.diid.stayflow.billing.application.command.CancelFolioCommand
import com.diid.stayflow.billing.application.result.CancelledFolioResult

/**
 * System write for booking cancellation and no-show (contract 04 §2): drops ROOM / DISCOUNT, keeps the money paid as
 * CANCELLATION_FEE lines when asked to, and closes the folio at balance 0.
 */
fun interface CancelFolioUseCase {
    fun execute(command: CancelFolioCommand): CancelledFolioResult
}
