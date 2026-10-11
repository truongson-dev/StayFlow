package com.diid.stayflow.authentication.domain.model

/**
 * Supported OTP purposes; action verification also accepts Owner identities. The use case chooses the purpose; HTTP callers cannot select it freely.
 */
enum class ChallengePurpose {
    EMAIL_VERIFICATION,
    PASSWORD_RESET,
    PASSWORD_RESET_LINK,
    ACTION_VERIFICATION,
}
