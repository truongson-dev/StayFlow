package com.diid.stayflow.guest.adapter.outbound.security

import com.diid.stayflow.guest.application.port.outbound.CheckinGroupSecrets
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64

/** Six-character `[A-Z0-9]` group codes and 256-bit URL-safe browser tokens, stored only as SHA-256 hex. */
class SecureCheckinGroupSecrets : CheckinGroupSecrets {
    private val random = SecureRandom()

    override fun newCode(): String = String(CharArray(CODE_LENGTH) { ALPHABET[random.nextInt(ALPHABET.length)] })

    override fun newToken(): String = Base64.getUrlEncoder().withoutPadding().encodeToString(ByteArray(TOKEN_BYTES).also(random::nextBytes))

    override fun hash(token: String): String =
        MessageDigest
            .getInstance("SHA-256")
            .digest(token.toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it) }

    private companion object {
        const val ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
        const val CODE_LENGTH = 6
        const val TOKEN_BYTES = 32
    }
}
