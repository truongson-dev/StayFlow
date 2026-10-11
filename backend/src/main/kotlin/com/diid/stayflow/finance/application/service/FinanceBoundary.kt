package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.result.FinanceOperationException
import com.diid.stayflow.finance.application.result.FinanceOperationFailureKind
import com.diid.stayflow.finance.domain.exception.FinanceFailure
import java.security.MessageDigest

/** Domain failures leave the context only as its public [FinanceOperationException]. */
internal fun <T> financeOperation(block: () -> T): T =
    try {
        block()
    } catch (failure: FinanceFailure) {
        throw FinanceOperationException(
            failure.code,
            FinanceOperationFailureKind.valueOf(failure.kind.name),
            failure.message ?: failure.code,
            failure.params,
        )
    }

/** SHA-256 over the normalized request fields; order is part of the fingerprint. */
internal fun fingerprint(vararg fields: Any?): String {
    val canonical = fields.joinToString("\u0000") { it?.toString()?.let { value -> "v:$value" } ?: "null" }
    return MessageDigest
        .getInstance("SHA-256")
        .digest(canonical.toByteArray(Charsets.UTF_8))
        .joinToString("") { "%02x".format(it) }
}
