package com.diid.stayflow.authorization.application.port.outbound

/** The stable operation/target controls resend scope; binding contains the exact mutable content being approved. */
data class AuthorizationVerificationAction(
    val operation: String,
    val targetId: String,
    val binding: String,
) {
    override fun toString() = "AuthorizationVerificationAction(operation=$operation, targetId=$targetId, binding=redacted)"
}
