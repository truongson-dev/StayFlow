package com.diid.stayflow.einvoice.application.port.inbound

/**
 * System port of the reconcile job: fails stale ISSUING claims as outcome unknown and reconciles due PROCESSING
 * invoices with MISA. Returns how many invoices it handled.
 */
fun interface ReconcileDueEinvoicesUseCase {
    fun execute(): Int
}
