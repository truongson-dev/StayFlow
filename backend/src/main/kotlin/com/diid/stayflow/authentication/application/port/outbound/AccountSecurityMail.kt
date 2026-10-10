package com.diid.stayflow.authentication.application.port.outbound

/**
 * Security notices about an account, sent to the people the change concerns. The production adapter queues each mail until
 * the surrounding transaction commits, so a rolled-back change tells nobody. Mail never carries a password or a code.
 */
interface AccountSecurityMail {
    /** The password of the account was changed or reset; sent to the account's own login email, whoever did it. */
    fun passwordChanged(
        email: String,
        name: String?,
    )

    /** The account now signs in with [newEmail]; both the old and the new address are told. */
    fun loginEmailChanged(
        oldEmail: String,
        newEmail: String,
        name: String?,
    )

    /** An Admin disabled or re-enabled the Owner's account. */
    fun ownerAccountStatusChanged(
        email: String,
        name: String?,
        active: Boolean,
    )
}
