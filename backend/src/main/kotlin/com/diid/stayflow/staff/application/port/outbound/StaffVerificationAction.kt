package com.diid.stayflow.staff.application.port.outbound

/** The stable operation/target controls resend scope; binding contains the exact mutable content being approved. */
data class StaffVerificationAction(
    val operation: String,
    val targetId: String,
    val binding: String,
) {
    override fun toString() = "StaffVerificationAction(operation=$operation, targetId=$targetId, binding=redacted)"
}
