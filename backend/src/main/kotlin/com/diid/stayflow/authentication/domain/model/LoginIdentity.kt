package com.diid.stayflow.authentication.domain.model

/**
 * One normalized email and its single password. Owner, Staff and Agency accounts that share the email link to the same
 * identity, so a person has one password and one OTP no matter how many roles the email holds. Admin is never linked.
 */
data class LoginIdentity(
    val id: String,
    val email: String,
    val passwordHash: String,
) {
    init {
        require(id.isNotBlank()) { "A login identity needs an identifier" }
        require(email.isNotBlank() && email == email.trim().lowercase()) { "A login identity email is normalized" }
        require(passwordHash.isNotBlank()) { "A login identity needs a credential hash" }
    }

    override fun toString() = "LoginIdentity(id=$id, email=$email, passwordHash=redacted)"
}
