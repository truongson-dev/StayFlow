package com.diid.stayflow.authorization.adapter.inbound.web

import com.diid.stayflow.authorization.adapter.inbound.web.request.DelegationChangeRequest
import com.diid.stayflow.authorization.adapter.inbound.web.request.PermissionChangeRequest
import com.diid.stayflow.authorization.adapter.inbound.web.request.RoleChangeRequest
import jakarta.validation.Validation
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class OtpRequestValidationTest {
    private fun requests(code: String): List<Any> =
        listOf(
            PermissionChangeRequest(emptySet(), 0, "challenge", code),
            RoleChangeRequest(emptySet(), 0, "challenge", code),
            DelegationChangeRequest(emptySet(), 0, "challenge", code),
        )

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
