package com.diid.stayflow.inventory.application.port.inbound

import com.diid.stayflow.inventory.application.command.PreviewGuestOrderCommand
import com.diid.stayflow.inventory.application.result.GuestOrderPreviewResult

fun interface PreviewGuestOrderUseCase {
    fun execute(command: PreviewGuestOrderCommand): GuestOrderPreviewResult
}
