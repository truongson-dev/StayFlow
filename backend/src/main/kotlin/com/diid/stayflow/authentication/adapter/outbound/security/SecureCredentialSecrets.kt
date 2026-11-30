package com.diid.stayflow.authentication.adapter.outbound.security

import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.authentication.application.port.outbound.SecretDigester
import com.diid.stayflow.authentication.application.port.outbound.SecretGenerator
import com.diid.stayflow.authentication.domain.service.OtpChallengePolicy
import org.springframework.security.crypto.password.Pbkdf2PasswordEncoder
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * Creates password hashes and random secrets; uses the server's secret key to hash OTPs and refresh secrets.
 * Random password salts prevent equal passwords from having equal stored hashes.
 * Domain and application code choose token formats, challenge formats and expiry rules.
 */
class SecureCredentialSecrets(
    private val pepper: ByteArray,
) : PasswordHasher,
    SecretGenerator,
    SecretDigester {
    private val random = SecureRandom()
    private val passwords = Pbkdf2PasswordEncoder.defaultsForSpringSecurity_v5_8()

    // Missing accounts still run PBKDF2 to reduce the difference in hashing work between lookup outcomes.
    private val dummyHash = passwords.encode("invalid-account-constant-work")

    override fun passwordHash(password: String): String = requireNotNull(passwords.encode(password))

    override fun passwordMatches(
        password: String,
        hash: String?,
    ): Boolean =
        try {
            passwords.matches(password, hash ?: dummyHash) && hash != null
        } catch (_: IllegalArgumentException) {
            false
        }

    override fun randomToken(): String = Base64.getUrlEncoder().withoutPadding().encodeToString(ByteArray(32).also(random::nextBytes))

    // Each digit is drawn independently so every code of the domain length is equally likely.
    override fun randomCode(): String = CharArray(OtpChallengePolicy.CODE_LENGTH) { '0' + random.nextInt(10) }.concatToString()

    override fun digest(value: String): String =
        Mac.getInstance("HmacSHA256").run {
            init(SecretKeySpec(pepper, "HmacSHA256"))
            Base64.getUrlEncoder().withoutPadding().encodeToString(doFinal(value.toByteArray(Charsets.UTF_8)))
        }

    // Use the JDK digest comparison rather than ordinary string equality or comparing raw secrets.
    override fun matchesDigest(
        value: String,
        digest: String,
    ): Boolean = MessageDigest.isEqual(this.digest(value).toByteArray(Charsets.US_ASCII), digest.toByteArray(Charsets.US_ASCII))
}
