package com.diid.stayflow.staff.application.port.outbound

/** Who a Staff mail is addressed to; never logged. */
data class StaffMailContact(
    val name: String,
    val email: String,
)

/**
 * Notices to a Staff member about their own account. The production adapter queues each mail until the caller's
 * transaction commits, so a rolled-back change tells nobody. Mail never carries a password.
 */
interface StaffMail {
    fun accountCreated(
        to: StaffMailContact,
        hotel: String,
        usesExistingLogin: Boolean,
    )

    fun accountDeactivated(
        to: StaffMailContact,
        hotel: String,
    )
}
