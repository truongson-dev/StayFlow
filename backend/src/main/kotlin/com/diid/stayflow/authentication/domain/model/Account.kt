package com.diid.stayflow.authentication.domain.model

import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException

/**
 * A password account with separate account and property availability states.
 * Sign-in, refresh and authenticated requests must recheck the current state.
 */
data class Account(
    val subject: Subject,
    val email: String,
    val passwordHash: String,
    val active: Boolean,
    val accommodationAvailable: Boolean = true,
    /** Display name of the account holder when its owning context keeps one; never a credential. */
    val name: String? = null,
    /** Contact phone of the account holder (Staff profile, Owner account); null when none is kept. */
    val phone: String? = null,
) {
    init {
        require(subject.type != SubjectType.GUEST) { "Reservations are not password accounts" }
        require(email.isNotBlank()) { "An account needs an email address" }
        require(passwordHash.isNotBlank()) { "An account needs a credential hash" }
    }

    fun requireActive(): Account {
        if (!isAvailable()) throw IdentityAuthenticationException()
        return this
    }

    fun isAvailable(): Boolean = active && accommodationAvailable

    fun acceptsCredentials(passwordMatches: Boolean): Boolean = isAvailable() && passwordMatches
}
