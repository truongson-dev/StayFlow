package com.diid.stayflow.audit.application.result

/** [params] carry the values a client needs to explain [code], e.g. `expiresAt` for `SUBSCRIPTION_EXPIRED`. */
class AuditFailure(
    val code: String,
    val status: Int,
    val params: Map<String, Any> = emptyMap(),
) : RuntimeException(code)
