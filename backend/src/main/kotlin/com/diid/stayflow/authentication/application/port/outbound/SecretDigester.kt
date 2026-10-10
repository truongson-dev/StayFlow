package com.diid.stayflow.authentication.application.port.outbound

/**
 * Hashes and checks secrets with a server key so database records do not contain usable OTPs or refresh secrets.
 */
interface SecretDigester {
    fun digest(value: String): String

    fun matchesDigest(
        value: String,
        digest: String,
    ): Boolean
}
