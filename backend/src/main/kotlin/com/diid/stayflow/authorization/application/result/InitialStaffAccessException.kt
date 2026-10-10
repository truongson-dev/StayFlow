package com.diid.stayflow.authorization.application.result

/** Stable creation-boundary failure, mapped by consumer adapters into their local vocabulary. */
class InitialStaffAccessException(
    val code: String,
    val kind: String,
) : RuntimeException(code)
