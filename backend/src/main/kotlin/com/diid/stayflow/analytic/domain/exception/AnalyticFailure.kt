package com.diid.stayflow.analytic.domain.exception

enum class AnalyticFailureKind {
    INVALID_INPUT,
    UNAUTHENTICATED,
    FORBIDDEN,
    NOT_FOUND,
    CONFLICT,
    UNAVAILABLE,
}

/** [code] is the stable client contract; [params] carry the values a client needs to explain it. */
class AnalyticFailure(
    val code: String,
    val kind: AnalyticFailureKind,
    message: String,
    val params: Map<String, Any> = emptyMap(),
) : RuntimeException(message)

fun analyticRequire(
    condition: Boolean,
    kind: AnalyticFailureKind,
    message: String,
    code: String = "ANALYTIC_${kind.name}",
) {
    if (!condition) throw AnalyticFailure(code, kind, message)
}
