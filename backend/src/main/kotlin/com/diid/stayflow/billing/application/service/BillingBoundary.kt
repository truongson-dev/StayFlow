package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.result.BillingOperationException
import com.diid.stayflow.billing.application.result.BillingOperationFailureKind
import com.diid.stayflow.billing.domain.exception.BillingFailure
import java.security.MessageDigest

/** Domain failures leave the context only as its public [BillingOperationException]. */
internal fun <T> billingOperation(block: () -> T): T =
    try {
        block()
    } catch (failure: BillingFailure) {
        throw BillingOperationException(
            failure.code,
            BillingOperationFailureKind.valueOf(failure.kind.name),
            failure.message ?: failure.code,
            failure.params,
        )
    }

/** SHA-256 over the request fields of contract 04 §1 `(folioId, kind, method, amount)`; order is part of it. */
internal fun fingerprint(vararg fields: Any?): String {
    val canonical = fields.joinToString("\u0000") { it?.toString()?.let { value -> "v:$value" } ?: "null" }
    return MessageDigest
        .getInstance("SHA-256")
        .digest(canonical.toByteArray(Charsets.UTF_8))
        .joinToString("") { "%02x".format(it) }
}
