package com.diid.stayflow.agency.domain.exception

enum class AgencyFailureKind {
    INVALID_INPUT,
    UNAUTHENTICATED,
    FORBIDDEN,
    NOT_FOUND,
    CONFLICT,
}

class AgencyFailure(
    val code: String,
    val kind: AgencyFailureKind,
    override val message: String,
    val params: Map<String, Any> = emptyMap(),
) : RuntimeException(message)

fun invalid(
    message: String,
    code: String = "AGENCY_INVALID_INPUT",
    params: Map<String, Any> = emptyMap(),
): Nothing = throw AgencyFailure(code, AgencyFailureKind.INVALID_INPUT, message, params)

fun missing(): Nothing = throw AgencyFailure("AGENCY_NOT_FOUND", AgencyFailureKind.NOT_FOUND, "Agency account not found")

fun conflict(
    message: String,
    code: String = "AGENCY_CONFLICT",
): Nothing = throw AgencyFailure(code, AgencyFailureKind.CONFLICT, message)

fun forbidden(): Nothing = throw AgencyFailure("AGENCY_FORBIDDEN", AgencyFailureKind.FORBIDDEN, "Operation is not permitted")
