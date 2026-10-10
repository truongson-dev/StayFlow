package com.diid.stayflow.authentication.application.result

/** A rejected attempt is returned, not thrown, so the enclosing business transaction can commit its attempt count. */
data class ActionVerificationResult(
    val accepted: Boolean,
)
