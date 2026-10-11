package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.authentication.domain.model.Account
import com.diid.stayflow.authentication.domain.model.SignInEntrance
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.model.SubjectType
import com.diid.stayflow.authentication.domain.port.outbound.AccountRepository
import com.diid.stayflow.authentication.domain.port.outbound.LoginIdentityRepository
import com.diid.stayflow.authentication.domain.service.AdminNetworkPolicy
import com.diid.stayflow.authentication.domain.service.CredentialPolicy

/**
 * Resolves an email and password to the account that signs in. People are found through their login identity, which
 * holds the single password of all their roles; Admin keeps its own credential and is looked up by its own email.
 * The caller owns the whole use case transaction; this helper never starts or commits one.
 */
class CredentialAuthenticator(
    private val accounts: AccountRepository,
    private val identities: LoginIdentityRepository,
    private val passwords: PasswordHasher,
    private val policy: CredentialPolicy,
    private val adminNetwork: AdminNetworkPolicy,
) {
    /**
     * The account for one sign-in OTP. [type] is a hint for the application: absent or HOTEL means the hotel entrance
     * (Owner or Staff, never ambiguous); OWNER, STAFF and AGENCY name the role the person picked; ADMIN is the separate Admin login,
     * found only when the request came through the admin network ([viaAdminNetwork]); otherwise it fails like a wrong password.
     */
    fun authenticate(
        type: String?,
        email: String,
        password: String,
        accommodationId: String?,
        viaAdminNetwork: Boolean = false,
    ): Account {
        policy.requireSignInPassword(password)
        val normalizedEmail = policy.normalizeEmail(email)
        val candidate =
            if (type == ADMIN) {
                policy.accountType(type, accommodationId)
                // Outside the admin network the lookup is skipped, so the failure and its dummy hash check match a wrong password.
                accounts.findAdminByEmail(normalizedEmail)?.subject?.takeIf { adminNetwork.permits(SubjectType.ADMIN, viaAdminNetwork) }
            } else {
                val selected = selector(type, accommodationId)
                identities
                    .findByEmail(normalizedEmail)
                    ?.let { identity -> identities.subjects(identity.id).filter(selected).singleOrNull() }
            }
        return verify(candidate, normalizedEmail, password) ?: throw IdentityAuthenticationException()
    }

    /**
     * Every available role of the person that can be used in [entrance], in the order the entrance offers them.
     * A missing or wrong identity takes the same dummy hash check as a real one and yields no roles.
     */
    fun roles(
        entrance: SignInEntrance,
        email: String,
        password: String,
    ): List<Account> {
        policy.requireSignInPassword(password)
        val identity = identities.findByEmail(policy.normalizeEmail(email))
        val matches = passwords.passwordMatches(password, identity?.passwordHash)
        if (identity == null || !matches) return emptyList()
        return identities
            .subjects(identity.id)
            .filter { entrance.admits(it.type) }
            .sortedBy { entrance.rank(it.type) }
            .mapNotNull { accounts.find(it) }
            .filter { it.isAvailable() }
    }

    private fun selector(
        type: String?,
        accommodationId: String?,
    ): (Subject) -> Boolean {
        // Apps older than the HOTEL entrance omit the type, which then meant Staff (optionally of one hotel).
        val requested = type ?: if (accommodationId == null) HOTEL else "STAFF"
        if (requested == HOTEL) {
            policy.requireHotelScope(accommodationId)
            return { SignInEntrance.HOTEL.admits(it.type) }
        }
        // A legacy hotel hint is accepted but never selects the account: the email is globally unique.
        val role = policy.accountType(requested, accommodationId)
        return { it.type == role }
    }

    private fun verify(
        candidate: Subject?,
        normalizedEmail: String,
        password: String,
    ): Account? {
        // Recheck email and availability after the lock; resolution is not an authorization token.
        val account =
            candidate
                ?.let { accounts.find(it, lock = true) }
                ?.takeIf { policy.normalizeEmail(it.email) == normalizedEmail }
        val matches = passwords.passwordMatches(password, account?.passwordHash)
        return account?.takeIf { it.acceptsCredentials(matches) }
    }

    private companion object {
        const val ADMIN = "ADMIN"
        const val HOTEL = "HOTEL"
    }
}
