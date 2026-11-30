package com.diid.stayflow.reporting.domain.exception

enum class ReportingFailureKind {
    INVALID_INPUT,
    UNAUTHENTICATED,
    FORBIDDEN,
    NOT_FOUND,
    CONFLICT,
    UNAVAILABLE,
}

/** [code] is the stable client contract; [params] carry the values a client needs to explain it. */
class ReportingFailure(
    val code: String,
    val kind: ReportingFailureKind,
    message: String,
    val params: Map<String, Any> = emptyMap(),
) : RuntimeException(message)

/** Invalid request value named by its request field. */
fun invalidField(
    field: String,
    message: String,
): Nothing = throw ReportingFailure("REPORTING_INVALID_INPUT", ReportingFailureKind.INVALID_INPUT, message, mapOf("field" to field))

fun missing(message: String = "Report not found"): Nothing =
    throw ReportingFailure("REPORTING_NOT_FOUND", ReportingFailureKind.NOT_FOUND, message)

/** A request range the analytics refuse: [code] names the rule, [field] the request field that breaks it. */
fun invalidRange(
    code: String,
    field: String,
    message: String,
    params: Map<String, Any> = emptyMap(),
): Nothing = throw ReportingFailure(code, ReportingFailureKind.INVALID_INPUT, message, mapOf("field" to field) + params)
