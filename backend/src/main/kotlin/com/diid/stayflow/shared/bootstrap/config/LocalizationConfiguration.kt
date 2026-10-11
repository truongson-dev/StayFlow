package com.diid.stayflow.shared.bootstrap.config

import org.springframework.context.MessageSource
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.support.ResourceBundleMessageSource
import org.springframework.web.servlet.LocaleResolver
import org.springframework.web.servlet.i18n.AcceptHeaderLocaleResolver
import java.util.Locale

/**
 * The backend localizes only push text and the OTP email; API errors stay stable codes that clients translate.
 * Accept-Language resolves to vi, en or ko; anything else, or no header, falls back to vi.
 */
@Configuration(proxyBeanMethods = false)
class LocalizationConfiguration {
    @Bean(name = ["localeResolver"])
    fun localeResolver(): LocaleResolver =
        AcceptHeaderLocaleResolver().apply {
            supportedLocales = SUPPORTED
            setDefaultLocale(DEFAULT)
        }

    @Bean(name = ["messageSource"])
    fun messageSource(): MessageSource =
        ResourceBundleMessageSource().apply {
            setBasename("i18n/messages")
            setDefaultEncoding(Charsets.UTF_8.name())
            // A server in another system locale must still fall back to vi, never to that locale.
            setFallbackToSystemLocale(false)
            setDefaultLocale(DEFAULT)
        }

    companion object {
        val DEFAULT: Locale = Locale.forLanguageTag("vi")
        val SUPPORTED: List<Locale> = listOf(DEFAULT, Locale.ENGLISH, Locale.KOREAN)
    }
}
