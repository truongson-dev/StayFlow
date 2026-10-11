package com.diid.stayflow.authorization.application.result

/** Stable boundary failure; consumers map it into their own authorization vocabulary. */
class InitialAgencyMembershipAccessException(
    val code: String,
    val kind: String,
) : RuntimeException(code)
