package com.diid.stayflow.staff.application.port.outbound

import java.time.Instant

interface StaffCredentials {
    /**
     * Gives the staff member a login. An email that already signs in to StayFlow keeps its password: the account links to
     * that login and the typed password is ignored. Returns whether the email already had a login.
     */
    fun create(
        staffId: String,
        scope: String,
        password: String,
        now: Instant,
    ): Boolean

    /** Moves the staff member's login to the email just saved on the profile, keeping the password. */
    fun changeEmail(
        staffId: String,
        scope: String,
        email: String,
    )
}
