package com.diid.stayflow.einvoice.application.port.outbound

/** The stable operation/target controls resend scope; binding contains the exact mutable content being approved. */
data class EinvoiceVerificationAction(
    val operation: String,
    val targetId: String,
    val binding: String,
) {
    override fun toString() = "EinvoiceVerificationAction(operation=$operation, targetId=$targetId, binding=redacted)"
}
