package com.diid.stayflow.pmsautomation.domain.exception

enum class NavigationFailureKind { INVALID, UNAUTHENTICATED, FORBIDDEN, NOT_FOUND, CONFLICT, LIMIT, UNAVAILABLE }

/** A refused navigation request; [reason] says which rule refused it when the code alone does not (recipe drift). */
class NavigationFailure(
    val code: String,
    val kind: NavigationFailureKind = NavigationFailureKind.INVALID,
    val reason: String? = null,
) : RuntimeException(code)
