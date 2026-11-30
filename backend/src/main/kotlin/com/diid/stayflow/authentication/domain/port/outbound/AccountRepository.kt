package com.diid.stayflow.authentication.domain.port.outbound

import com.diid.stayflow.authentication.domain.model.Account
import com.diid.stayflow.authentication.domain.model.Subject
import java.time.Instant

/**
 * Reads accounts and changes their credential while preserving the account and accommodation scope.
 * lock=true acquires write locks in the current transaction, before locking an OTP or refresh session.
 * Owner, Staff and Agency accounts take the password of their login identity; Admin keeps its own.
 */
interface AccountRepository {
    /** Admin accounts only; people sign in through their login identity. */
    fun findAdminByEmail(email: String): Account?

    /** Null means no verified account, including a login identity moved while waiting for its lock. */
    fun find(
        subject: Subject,
        lock: Boolean = false,
    ): Account?

    fun updatePassword(
        subject: Subject,
        hash: String,
        now: Instant,
    )
}
