package com.diid.stayflow.shared.testing

import com.diid.stayflow.authentication.application.port.outbound.VerificationEmail
import com.diid.stayflow.authentication.domain.model.ChallengePurpose
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary
import java.time.Instant
import java.util.concurrent.CopyOnWriteArrayList

/**
 * Replaces SMTP so HTTP tests sign in through the same email OTP flow as clients.
 * Import [Adapters] in a test context that has no capturing email of its own.
 */
class CapturedVerificationEmail : VerificationEmail {
    private val deliveries = CopyOnWriteArrayList<Pair<String, String>>()

    override fun send(
        email: String,
        name: String?,
        purpose: ChallengePurpose,
        code: String,
        expiresAt: Instant,
    ) {
        deliveries += email to code
    }

    /** Account emails are compared like sign-in lookup: trimmed and case-insensitive. */
    fun code(email: String): String = deliveries.last { it.first.trim().equals(email.trim(), ignoreCase = true) }.second

    @TestConfiguration(proxyBeanMethods = false)
    class Adapters {
        @Bean @Primary
        fun capturedVerificationEmail() = CapturedVerificationEmail()
    }
}
