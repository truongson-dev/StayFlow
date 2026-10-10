package com.diid.stayflow.authentication.domain.service

import com.diid.stayflow.authentication.domain.model.OtpCodeConfiguration

/** Unconfigured accounts always use random email codes; matching uses the credential email rules. */
class OtpCodeConfigurationPolicy(
    accounts: Map<String, OtpCodeConfiguration> = emptyMap(),
    private val credentials: CredentialPolicy = CredentialPolicy(),
) {
    private val random = OtpCodeConfiguration()
    private val overrides = accounts.mapKeys { credentials.normalizeEmail(it.key) }

    init {
        require(overrides.size == accounts.size) { "OTP account configuration contains duplicate normalized emails" }
    }

    fun forEmail(email: String): OtpCodeConfiguration = overrides[credentials.normalizeEmail(email)] ?: random
}
