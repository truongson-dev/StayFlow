package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.port.outbound.SecretDigester
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.authentication.domain.model.Account
import com.diid.stayflow.authentication.domain.service.OtpChallengePolicy

/** Link secrets use a separate namespace from six-digit OTPs and never appear in persisted identifiers. */
class OwnerPasswordResetLinks(
    private val digester: SecretDigester,
    private val policy: OtpChallengePolicy,
) {
    fun identifier(token: String): String {
        if (!token.matches(Regex("[A-Za-z0-9_-]{43}"))) throw IdentityAuthenticationException("PASSWORD_RESET_LINK_INVALID")
        return "owner-reset-link:" + digester.digest(token)
    }

    fun secretHash(token: String) = digester.digest("owner-reset-link:$token")

    fun secretMatches(
        token: String,
        hash: String,
    ) = digester.matchesDigest("owner-reset-link:$token", hash)

    fun binding(account: Account) = digester.digest(policy.actionMaterial(account))

    fun bindingMatches(
        account: Account,
        digest: String?,
    ) = digest != null && digester.matchesDigest(policy.actionMaterial(account), digest)
}
