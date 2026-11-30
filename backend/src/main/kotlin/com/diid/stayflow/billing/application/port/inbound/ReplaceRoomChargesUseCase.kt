package com.diid.stayflow.billing.application.port.inbound

import com.diid.stayflow.billing.application.command.ReplaceRoomChargesCommand
import com.diid.stayflow.billing.application.result.FolioBalanceResult

/** System write for booking pricing: replaces ROOM / DISCOUNT lines while the folio is OPEN (`BILLING_FOLIO_CLOSED`). */
fun interface ReplaceRoomChargesUseCase {
    fun execute(command: ReplaceRoomChargesCommand): FolioBalanceResult
}
