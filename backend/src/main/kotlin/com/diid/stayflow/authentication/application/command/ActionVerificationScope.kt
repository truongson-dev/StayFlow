package com.diid.stayflow.authentication.application.command

/** Server-owned operation and stable target; callers must not derive either from mutable request content. */
data class ActionVerificationScope(
    val operation: String,
    val targetId: String,
)
