package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.authentication.domain.model.LoginIdentity
import com.diid.stayflow.authentication.domain.port.outbound.LoginIdentityRepository
import java.time.Instant
import java.util.UUID

/**
 * The one place that gives a new account its login. An email that already signs in keeps its identity and its
 * password: the new account links to it, and the password the creator typed is neither hashed nor stored, so creating
 * an account never replaces or resets a password a person already has.
 */
class LoginIdentityProvisioning(
    private val identities: LoginIdentityRepository,
    private val passwords: PasswordHasher,
) {
    /** Finds the identity of a normalized email, or opens it with the given password when the email has none. */
    fun attach(
        email: String,
        password: String,
        now: Instant,
    ): AttachedLogin {
        identities.lockEmail(email)
        identities.findByEmail(email, lock = true)?.let { return AttachedLogin(it.id, usesExistingLogin = true) }
        val id = UUID.randomUUID().toString()
        identities.create(LoginIdentity(id, email, passwords.passwordHash(password)), now)
        return AttachedLogin(id, usesExistingLogin = false)
    }
}

/** The identity a new account links to, and whether it was already there. */
data class AttachedLogin(
    val identityId: String,
    val usesExistingLogin: Boolean,
)
