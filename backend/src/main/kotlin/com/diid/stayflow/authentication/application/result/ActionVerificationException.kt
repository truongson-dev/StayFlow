package com.diid.stayflow.authentication.application.result

/** Public application failure; consumers translate this without depending on Authentication domain exceptions. */
class ActionVerificationException(
    val code: String,
    val retryAfterSeconds: Long? = null,
) : RuntimeException(code)
