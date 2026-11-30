package com.diid.stayflow.configuration.application.port.outbound

/** The stable operation/target controls resend scope; binding contains the exact mutable content being approved. */
data class ConfigurationVerificationAction(
    val operation: String,
    val targetId: String,
    val binding: String,
) {
    override fun toString() = "ConfigurationVerificationAction(operation=$operation, targetId=$targetId, binding=redacted)"
}
