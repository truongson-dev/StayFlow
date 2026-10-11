package com.diid.stayflow.authentication.infrastructure.config

import com.diid.stayflow.authentication.adapter.inbound.web.mapper.IdentityWebMapper
import com.diid.stayflow.authentication.adapter.inbound.web.security.GuestDeviceCookiePolicy
import com.diid.stayflow.authentication.adapter.outbound.email.AfterCommitVerificationEmail
import com.diid.stayflow.authentication.adapter.outbound.email.EmailAccountSecurityMail
import com.diid.stayflow.authentication.adapter.outbound.email.SmtpVerificationEmail
import com.diid.stayflow.authentication.adapter.outbound.email.VerificationMailLayout
import com.diid.stayflow.authentication.adapter.outbound.security.SecureCredentialSecrets
import com.diid.stayflow.authentication.adapter.outbound.security.SignedIdentityTokens
import com.diid.stayflow.authentication.adapter.outbound.transaction.SpringIdentityUnitOfWork
import com.diid.stayflow.authentication.application.port.outbound.AccountSecurityMail
import com.diid.stayflow.authentication.application.port.outbound.IdentityTokens
import com.diid.stayflow.authentication.application.port.outbound.IdentityUnitOfWork
import com.diid.stayflow.authentication.application.port.outbound.VerificationEmail
import com.diid.stayflow.authentication.domain.model.OtpCodeConfiguration
import com.diid.stayflow.authentication.domain.model.OtpCodeType
import com.diid.stayflow.authentication.domain.service.OtpCodeConfigurationPolicy
import com.diid.stayflow.shared.infrastructure.mail.AfterCommitMailer
import com.diid.stayflow.shared.infrastructure.mail.MailNotices
import com.diid.stayflow.shared.infrastructure.metrics.OperationalMetrics
import org.springframework.beans.factory.ObjectProvider
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.MessageSource
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.annotation.PropertySource
import org.springframework.core.env.Environment
import org.springframework.mail.javamail.JavaMailSender
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor
import org.springframework.transaction.PlatformTransactionManager
import java.net.URI
import java.time.Clock
import java.util.Base64
import java.util.Locale
import java.util.concurrent.ThreadPoolExecutor

/**
 * Connects runtime adapters and reads deployment settings; account, OTP and session rules live in the domain.
 * The application requires explicit signing keys and database settings.
 */
@Configuration(proxyBeanMethods = false)
@PropertySource("classpath:authentication.properties")
class IdentityConfiguration {
    private fun key(
        environment: Environment,
        name: String,
    ): ByteArray {
        val raw = environment.getRequiredProperty(name)
        val key =
            try {
                Base64.getDecoder().decode(raw)
            } catch (_: IllegalArgumentException) {
                error("$name must be base64")
            }
        require(key.size >= 32) { "$name must contain at least 32 random bytes" }
        return key
    }

    @Bean fun identityWebMapper(clock: Clock): IdentityWebMapper = IdentityWebMapper(clock)

    @Bean fun guestDeviceCookiePolicy(environment: Environment) =
        GuestDeviceCookiePolicy(
            environment.getProperty("authentication.guest-device-origin")?.takeIf(String::isNotBlank)
                ?: environment.getRequiredProperty("authentication.guest-app-url"),
        )

    @Bean fun credentialSecrets(environment: Environment) = SecureCredentialSecrets(key(environment, "authentication.secret-pepper"))

    @Bean fun otpCodeConfiguration(environment: Environment): OtpCodeConfigurationPolicy {
        val emails =
            (
                environment.getProperty("authentication.otp.account.email", "") + "," +
                    environment.getProperty("authentication.otp.account.emails", "")
            ).split(",")
                .map { it.trim().lowercase(Locale.ROOT) }
                .filter { it.isNotEmpty() }
                .toSet()
        require(emails.all { it.matches(Regex("[^\\s@,]+@[^\\s@,]+\\.[^\\s@,]+")) }) {
            "OTP overrides require explicit account email addresses"
        }
        val type = OtpCodeType.valueOf(environment.getProperty("authentication.otp.account.type", "rand").uppercase(Locale.ROOT))
        val code = environment.getProperty("authentication.otp.account.code", "").takeIf { it.isNotEmpty() }
        val configuration = OtpCodeConfiguration(type, code.takeIf { type == OtpCodeType.FIXED })
        require(emails.isNotEmpty() || type == OtpCodeType.RAND) { "Fixed OTP requires an explicitly configured account email" }
        return OtpCodeConfigurationPolicy(emails.associateWith { configuration })
    }

    @Bean fun identityTokens(
        environment: Environment,
        clock: Clock,
    ): IdentityTokens {
        val access = key(environment, "authentication.access-key")
        val guest = key(environment, "authentication.guest-access-key")
        // Reservation guest access and human session access use independent signing keys.
        require(!access.contentEquals(guest)) { "Human and guest access signing keys must differ" }
        return SignedIdentityTokens(access, guest, clock)
    }

    @Bean fun identityUnitOfWork(manager: PlatformTransactionManager): IdentityUnitOfWork = SpringIdentityUnitOfWork(manager)

    @Bean fun authenticationMailExecutor() =
        ThreadPoolTaskExecutor().apply {
            corePoolSize = 1
            maxPoolSize = 2
            queueCapacity = 100
            setThreadNamePrefix("authentication-mail-")
            // CallerRunsPolicy would delay HTTP responses with SMTP work; reject a full queue for the wrapper to handle.
            setRejectedExecutionHandler(ThreadPoolExecutor.AbortPolicy())
        }

    @Bean fun verificationEmail(
        @Qualifier("authenticationMailExecutor") executor: ThreadPoolTaskExecutor,
        sender: ObjectProvider<JavaMailSender>,
        environment: Environment,
        messages: MessageSource,
        clock: Clock,
        metrics: OperationalMetrics,
        @Value("\${authentication.email.logo-url}") logoUrl: String,
        @Value("\${authentication.email.website-url}") websiteUrl: String,
    ): VerificationEmail =
        AfterCommitVerificationEmail(
            SmtpVerificationEmail(
                sender.ifAvailable,
                environment.getProperty("authentication.email-from", "noreply@localhost"),
                messages,
                clock,
                VerificationMailLayout(absoluteUrl("authentication.email.logo-url", logoUrl).toString()),
                // The footer appends website paths, so the root always ends in a slash.
                absoluteUrl("authentication.email.website-url", websiteUrl).toString().trimEnd('/') + "/",
                environment.getRequiredProperty("authentication.console-url"),
            ),
            executor,
            observer = { metrics.mailDelivery(it) },
        )

    @Bean fun accountSecurityMail(
        mailer: AfterCommitMailer,
        notices: MailNotices,
    ): AccountSecurityMail = EmailAccountSecurityMail(mailer, notices)

    private fun absoluteUrl(
        property: String,
        value: String,
    ): URI {
        val url = URI(value.trim())
        require(url.isAbsolute && url.scheme in setOf("http", "https") && !url.host.isNullOrBlank()) {
            "$property must be an absolute http(s) URL"
        }
        return url
    }
}
