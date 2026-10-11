package com.diid.stayflow.support.application.port.outbound

enum class TrialRequestCaptchaVerdict {
    PASSED,
    REJECTED,

    /** The provider could not be asked or is not configured; the submission is refused (fail closed). */
    UNAVAILABLE,
}

/** Human check for the public trial form. */
fun interface TrialRequestCaptcha {
    fun verify(token: String): TrialRequestCaptchaVerdict
}
