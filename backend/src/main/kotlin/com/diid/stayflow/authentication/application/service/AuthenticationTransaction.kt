package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.port.outbound.IdentityUnitOfWork
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException

/**
 * Keeps all changes for one use case in a single transaction.
 * Authentication failures may still need to save a failed attempt or revoke tokens; unexpected errors roll everything back.
 */
class AuthenticationTransaction(
    private val work: IdentityUnitOfWork,
) {
    fun <V, T> afterVerification(
        verify: () -> V,
        success: (V) -> T,
    ): T =
        work
            .execute {
                val verified =
                    try {
                        Result.success(verify())
                    } catch (failure: IdentityAuthenticationException) {
                        Result.failure(failure)
                    }
                if (verified.isFailure) {
                    Result.failure<T>(requireNotNull(verified.exceptionOrNull()))
                } else {
                    Result.success(success(verified.getOrThrow()))
                }
            }.getOrThrow()

    /** Save failed attempts or token revocations before returning an authentication error, so retries cannot bypass them. */
    fun <T> execute(block: () -> T): T =
        work
            .execute {
                try {
                    Result.success(block())
                } catch (failure: IdentityAuthenticationException) {
                    Result.failure(failure)
                }
            }.getOrThrow()
}
