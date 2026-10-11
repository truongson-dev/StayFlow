package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.port.inbound.UserOnboardingUseCase
import com.diid.stayflow.authentication.application.port.outbound.CurrentIdentity
import com.diid.stayflow.authentication.application.port.outbound.UserOnboarding
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import java.time.Clock

/** Account experience, independent of hotel access, subscription, shifts or operational permissions. */
class UserOnboardingService(
    private val identity: CurrentIdentity,
    private val onboarding: UserOnboarding,
    private val clock: Clock,
) : UserOnboardingUseCase {
    override fun seen(platform: String): Boolean {
        validatePlatform(platform)
        val actor = actor()
        return onboarding.seen(actor.type, actor.id, platform)
    }

    override fun finish(
        platform: String,
        outcome: String,
    ) {
        validatePlatform(platform)
        if (outcome !in setOf("COMPLETED", "SKIPPED")) throw IdentityAuthenticationException("INVALID_ONBOARDING")
        val actor = actor()
        onboarding.finish(actor.type, actor.id, platform, outcome, clock.instant())
    }

    private fun actor() =
        identity.read()?.takeIf { it.type in setOf("STAFF", "OWNER", "AGENCY", "ADMIN") }
            ?: throw IdentityAuthenticationException()

    private fun validatePlatform(platform: String) {
        if (platform !in setOf("CONSOLE", "EXTENSION", "MOBILE")) throw IdentityAuthenticationException("INVALID_ONBOARDING")
    }
}
