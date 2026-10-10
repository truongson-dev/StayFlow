package com.diid.stayflow.property.adapter.inbound.web

import com.diid.stayflow.property.adapter.inbound.web.request.PmsProfileSelectionRequest
import com.diid.stayflow.property.adapter.inbound.web.request.PropertyVerificationRequest
import jakarta.validation.Validation
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class OtpRequestValidationTest {
    private fun requests(code: String): List<Any> =
        listOf(
            PropertyVerificationRequest("challenge", code),
        )

    @Test fun `PMS selection accepts selecting or clearing a profile without OTP`() {
        Validation.buildDefaultValidatorFactory().use { factory ->
            for (request in listOf(PmsProfileSelectionRequest("StayFlow"), PmsProfileSelectionRequest())) {
                assertTrue(factory.validator.validate(request).isEmpty())
            }
        }
    }

    @Test fun `OTP request validation accepts six ASCII digits and preserves leading zeros`() {
        Validation.buildDefaultValidatorFactory().use { factory ->
            for (code in listOf("000000", "004200", "123456", "999999")) {
                requests(code).forEach { request ->
                    assertTrue(factory.validator.validate(request).isEmpty(), "${request.javaClass.simpleName}: $code")
                }
            }
        }
    }

    @Test fun `OTP request validation rejects other lengths non digits and whitespace`() {
        Validation.buildDefaultValidatorFactory().use { factory ->
            for (code in listOf("", "1234", "12345", "1234567", "12345678", "abcdef", "12a456", " 12345", "12345 ", "１２３４５６")) {
                requests(code).forEach { request ->
                    assertTrue(
                        factory.validator.validate(request).any { it.propertyPath.toString() == "code" },
                        "${request.javaClass.simpleName}: $code",
                    )
                }
            }
        }
    }
}
