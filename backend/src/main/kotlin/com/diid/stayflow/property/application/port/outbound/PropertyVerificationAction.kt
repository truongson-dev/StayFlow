package com.diid.stayflow.property.application.port.outbound

/** The stable operation/target controls resend scope; binding contains the exact mutable content being approved. */
data class PropertyVerificationAction(
    val operation: String,
    val targetId: String,
    val binding: String,
) {
    override fun toString() = "PropertyVerificationAction(operation=$operation, targetId=$targetId, binding=redacted)"
}
