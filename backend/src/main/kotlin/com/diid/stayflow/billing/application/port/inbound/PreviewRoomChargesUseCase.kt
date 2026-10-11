package com.diid.stayflow.billing.application.port.inbound

import com.diid.stayflow.billing.application.command.ReplaceRoomChargesCommand
import com.diid.stayflow.billing.application.command.RoomChargeLine
import com.diid.stayflow.billing.application.result.FolioBalanceResult

/** Read-only replacement projection, including pending cancellation fees. Never changes charges or payments. */
fun interface PreviewRoomChargesUseCase {
    fun preview(
        command: ReplaceRoomChargesCommand,
        cancellationFees: List<RoomChargeLine>,
    ): FolioBalanceResult
}
