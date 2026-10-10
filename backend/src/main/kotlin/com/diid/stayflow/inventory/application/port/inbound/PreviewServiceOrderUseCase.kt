package com.diid.stayflow.inventory.application.port.inbound

import com.diid.stayflow.inventory.application.command.PreviewServiceOrderCommand
import com.diid.stayflow.inventory.application.result.ServiceOrderPreviewResult

fun interface PreviewServiceOrderUseCase {
    fun execute(command: PreviewServiceOrderCommand): ServiceOrderPreviewResult
}
