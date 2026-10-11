package com.diid.stayflow.property.application.port.inbound

import com.diid.stayflow.property.application.command.ReconcilePmsRoomStatusesCommand
import com.diid.stayflow.property.application.result.PmsReconcileResult

interface ReconcilePmsRoomStatusesUseCase {
    fun execute(input: ReconcilePmsRoomStatusesCommand): PmsReconcileResult
}
