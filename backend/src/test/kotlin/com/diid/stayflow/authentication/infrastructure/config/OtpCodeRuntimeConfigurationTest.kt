package com.diid.stayflow.authentication.infrastructure.config

import com.diid.stayflow.authentication.domain.model.OtpCodeType
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.springframework.mock.env.MockEnvironment

class OtpCodeRuntimeConfigurationTest {
    @Test fun `missing runtime settings leave every account random`() {
        val policy = IdentityConfiguration().otpCodeConfiguration(MockEnvironment())
        assertEquals(OtpCodeType.RAND, policy.forEmail("apple.stayflow@gmail.com").type)
    }

    @Test fun `fixed runtime configuration applies only to its named account`() {
        val environment =
            MockEnvironment()
                .withProperty("authentication.otp.account.email", "apple.stayflow@gmail.com")
                .withProperty("authentication.otp.account.type", "fixed")
                .withProperty("authentication.otp.account.code", "123456")
        val policy = IdentityConfiguration().otpCodeConfiguration(environment)
        assertEquals("123456", policy.forEmail("apple.stayflow@gmail.com").fixedCode)
        assertEquals(OtpCodeType.RAND, policy.forEmail("normal@gmail.com").type)
    }

    @Test fun `fixed startup rejects missing account missing code and unknown mode`() {
        for (environment in listOf(
            MockEnvironment()
                .withProperty(
                    "authentication.otp.account.type",
                    "fixed",
                ).withProperty("authentication.otp.account.code", "123456"),
            MockEnvironment()
                .withProperty(
                    "authentication.otp.account.email",
                    "apple.stayflow@gmail.com",
                ).withProperty("authentication.otp.account.type", "fixed"),
            MockEnvironment().withProperty("authentication.otp.account.type", "global-bypass"),
        )) {
            assertThrows(IllegalArgumentException::class.java) { IdentityConfiguration().otpCodeConfiguration(environment) }
        }
    }

    @Test fun `switching the configured account to rand stops using its retained fixed code`() {
        val environment =
            MockEnvironment()
                .withProperty("authentication.otp.account.email", "apple.stayflow@gmail.com")
                .withProperty("authentication.otp.account.type", "rand")
                .withProperty("authentication.otp.account.code", "123456")
        val policy = IdentityConfiguration().otpCodeConfiguration(environment)
        assertEquals(OtpCodeType.RAND, policy.forEmail("apple.stayflow@gmail.com").type)
    }

    @Test fun `explicit account list preserves legacy account and excludes other aliases`() {
        val environment =
            MockEnvironment()
                .withProperty("authentication.otp.account.email", "apple.stayflow@gmail.com")
                .withProperty("authentication.otp.account.emails", " APPLE+manager.diid@gmail.com,apple+housekeeper.diid@gmail.com ")
                .withProperty("authentication.otp.account.type", "fixed")
                .withProperty("authentication.otp.account.code", "123456")
        val policy = IdentityConfiguration().otpCodeConfiguration(environment)
        for (email in listOf("apple.stayflow@gmail.com", "apple+manager.diid@gmail.com", "apple+housekeeper.diid@gmail.com")) {
            assertEquals("123456", policy.forEmail(email).fixedCode)
        }
        for (email in listOf("apple+other.diid@gmail.com", "apple@gmail.com", "normal@gmail.com")) {
            assertEquals(OtpCodeType.RAND, policy.forEmail(email).type)
        }
    }

    @Test fun `additional list alone works and rand disables every override`() {
        val environment =
            MockEnvironment()
                .withProperty("authentication.otp.account.emails", "apple+manager.diid@gmail.com")
                .withProperty("authentication.otp.account.type", "fixed")
                .withProperty("authentication.otp.account.code", "123456")
        assertEquals("123456", IdentityConfiguration().otpCodeConfiguration(environment).forEmail("apple+manager.diid@gmail.com").fixedCode)
        environment.setProperty("authentication.otp.account.type", "rand")
        assertEquals(
            OtpCodeType.RAND,
            IdentityConfiguration().otpCodeConfiguration(environment).forEmail("apple+manager.diid@gmail.com").type,
        )
    }
}
