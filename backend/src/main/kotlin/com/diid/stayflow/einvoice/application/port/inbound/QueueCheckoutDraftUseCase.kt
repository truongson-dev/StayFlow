package com.diid.stayflow.einvoice.application.port.inbound

import com.diid.stayflow.einvoice.application.command.CreateCheckoutDraftCommand

/** Persists the draft intent in the caller's checkout transaction. */
fun interface QueueCheckoutDraftUseCase {
    fun execute(command: CreateCheckoutDraftCommand)
}
