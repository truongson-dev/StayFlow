package com.diid.stayflow.einvoice.application.port.inbound

fun interface ProcessCheckoutDraftsUseCase {
    fun execute(): Int
}
