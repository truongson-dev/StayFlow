package com.diid.stayflow.authentication.domain.port.outbound

import com.diid.stayflow.authentication.domain.model.LoginIdentity
import com.diid.stayflow.authentication.domain.model.LoginIdentityLock
import com.diid.stayflow.authentication.domain.model.Subject
import java.time.Instant

/**
 * Stores the credential shared by all accounts of one email. lock=true takes the email advisory lock and identity
 * row before organization/profile, OTP or session rows. Multi-account work must prepare its complete lock set first.
 */
interface LoginIdentityRepository {
    /** Lock all email keys in database key order, then identities by id, before any business rows.
     * Revalidate subject links after waiting; return STATE_CHANGED if a link moved.
     * Never follow a changed link by acquiring another lock late.
     */
    fun lockAccounts(
        subjects: List<Subject>,
        emails: List<String> = emptyList(),
    ): LoginIdentityLock

    fun findByEmail(
        email: String,
        lock: Boolean = false,
    ): LoginIdentity?

    /** Returns null when absent or when the subject moved while waiting: no verified identity is available. */
    fun findBySubject(
        subject: Subject,
        lock: Boolean = false,
    ): LoginIdentity?

    /** Linked Owner, Staff and Agency accounts in the fixed order Owner, Staff, Agency. */
    fun subjects(identityId: String): List<Subject>

    /**
     * Holds the right to open the identity of this email until the transaction ends. Whoever may create an identity
     * takes it before looking the email up, so two requests for one new email never both find it free.
     */
    fun lockEmail(email: String)

    /** Throws LoginEmailTakenException when the email already has an identity. */
    fun create(
        identity: LoginIdentity,
        now: Instant,
    )

    /** Links a Staff or Agency account; an Owner account is created already linked by its registration. */
    fun link(
        identityId: String,
        subject: Subject,
        now: Instant,
    )

    /** Points a linked Staff or Agency account at another identity, for a changed login email. */
    fun move(
        subject: Subject,
        identityId: String,
        now: Instant,
    )

    /** Removes an identity that no account is linked to any more. */
    fun delete(identityId: String)

    fun updatePassword(
        identityId: String,
        hash: String,
        now: Instant,
    )
}
