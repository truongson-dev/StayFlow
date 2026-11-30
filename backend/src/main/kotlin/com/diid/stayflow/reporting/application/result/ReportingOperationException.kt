package com.diid.stayflow.reporting.application.result

enum class ReportingOperationFailureKind {
    INVALID_INPUT,
    UNAUTHENTICATED,
    FORBIDDEN,
    NOT_FOUND,
    CONFLICT,
    UNAVAILABLE,
}

/** Public failure of every reporting use case; [code] is the client contract (e.g. `REPORTING_NOT_FOUND`). */
class ReportingOperationException(
    val code: String,
    val kind: ReportingOperationFailureKind,
    message: String,
    val params: Map<String, Any> = emptyMap(),
) : RuntimeException(message)
