package com.diid.stayflow.billing.application.port.inbound

import com.diid.stayflow.billing.application.command.ReinstateFolioCommand
import com.diid.stayflow.billing.application.command.ReinstateFolioRoomCommand
import com.diid.stayflow.billing.application.result.ReinstatedFolioResult

/**
 * System write for booking, which authorizes the reinstatement of a no-show: removes the money the no-show kept and the
 * legacy waivers written since, and opens the folio again if the no-show closed it.
 */
interface ReinstateFolioUseCase {
    fun execute(command: ReinstateFolioCommand): ReinstatedFolioResult

    fun execute(command: ReinstateFolioRoomCommand): ReinstatedFolioResult
}
