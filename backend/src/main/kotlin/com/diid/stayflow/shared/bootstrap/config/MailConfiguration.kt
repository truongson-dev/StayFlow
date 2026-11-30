package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.shared.infrastructure.mail.AfterCommitMailer
import com.diid.stayflow.shared.infrastructure.mail.MailLayout
import com.diid.stayflow.shared.infrastructure.mail.MailNotices
import com.diid.stayflow.shared.infrastructure.mail.MailSettings
import com.diid.stayflow.shared.infrastructure.mail.MailTransport
import com.diid.stayflow.shared.infrastructure.mail.SmtpMailTransport
import com.diid.stayflow.shared.infrastructure.metrics.OperationalMetrics
import org.springframework.beans.factory.ObjectProvider
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.annotation.PropertySource
import org.springframework.mail.javamail.JavaMailSender
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor
import java.net.URI
import java.util.concurrent.ThreadPoolExecutor

/** Wires the shared transactional mail mechanism once; contexts only inject [AfterCommitMailer] and [MailNotices]. */
@Configuration(proxyBeanMethods = false)
@PropertySource("classpath:mail.properties")
class MailConfiguration {
    @Bean fun mailSettings(
        @Value("\${mail.from}") from: String,
        @Value("\${mail.console-url}") consoleUrl: String,
        @Value("\${mail.admin-console-url}") adminConsoleUrl: String,
        @Value("\${mail.logo-url}") logoUrl: String,
        @Value("\${mail.website-url}") websiteUrl: String,
    ) = MailSettings(
        from.trim(),
        absoluteUrl("mail.console-url", consoleUrl),
        absoluteUrl("mail.admin-console-url", adminConsoleUrl),
        absoluteUrl("mail.logo-url", logoUrl),
        absoluteUrl("mail.website-url", websiteUrl),
    )

    @Bean fun mailLayout(settings: MailSettings) = MailLayout(settings.logo.toString())

    @Bean fun mailNotices(
        settings: MailSettings,
        layout: MailLayout,
    ) = MailNotices(settings, layout)

    @Bean fun mailTransport(
        sender: ObjectProvider<JavaMailSender>,
        settings: MailSettings,
    ): MailTransport = SmtpMailTransport(sender.ifAvailable, settings.from)

    @Bean fun mailExecutor() =
        ThreadPoolTaskExecutor().apply {
            corePoolSize = 2
            maxPoolSize = 2
            queueCapacity = 200
            setThreadNamePrefix("mail-")
            // CallerRunsPolicy would delay HTTP responses with SMTP work; reject a full queue for the mailer to log.
            setRejectedExecutionHandler(ThreadPoolExecutor.AbortPolicy())
        }

    @Bean fun afterCommitMailer(
        transport: MailTransport,
        @Qualifier("mailExecutor") executor: ThreadPoolTaskExecutor,
        metrics: OperationalMetrics,
    ) = AfterCommitMailer(transport, executor, observer = { metrics.mailDelivery(it) })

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
