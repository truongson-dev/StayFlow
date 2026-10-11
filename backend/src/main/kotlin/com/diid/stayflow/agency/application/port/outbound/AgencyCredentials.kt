package com.diid.stayflow.agency.application.port.outbound

interface AgencyCredentials {
    fun prepareLocks(
        accountIds: List<String>,
        emails: List<String>,
    )

    /**
     * Gives a new Agency account its login. An email that already signs in keeps its password: the account links to that
     * login and the typed password is ignored. Returns whether the email already had a login.
     */
    fun create(
        agencyId: String,
        email: String,
        password: String,
    ): Boolean

    /** Moves the account's login to a new email. */
    fun changeEmail(
        agencyId: String,
        email: String,
    )

    fun revoke(agencyId: String)
}
