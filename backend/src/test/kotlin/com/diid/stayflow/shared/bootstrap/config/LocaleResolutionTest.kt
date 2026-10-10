package com.diid.stayflow.shared.bootstrap.config

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.mock.web.MockHttpServletRequest

class LocaleResolutionTest {
    private val resolver = LocalizationConfiguration().localeResolver()

    @Test fun `Accept-Language resolves to vi en or ko and falls back to vi`() {
        val expected =
            mapOf(
                null to "vi",
                "" to "vi",
                "vi-VN" to "vi",
                "en" to "en",
                "en-US,en;q=0.9" to "en",
                "ko-KR" to "ko",
                "fr-FR" to "vi",
                "fr;q=1.0, ko;q=0.5" to "ko",
            )
        for ((header, language) in expected) {
            val request = MockHttpServletRequest()
            header?.let { request.addHeader("Accept-Language", it) }
            assertEquals(language, resolver.resolveLocale(request).language, "Accept-Language: $header")
        }
    }
}
