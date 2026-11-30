package com.diid.stayflow.booking.adapter.outbound.security

import com.diid.stayflow.booking.application.port.outbound.GuestAccessTokens
import com.diid.stayflow.booking.application.port.outbound.GuestCredentialUnavailable
import com.nimbusds.jose.JOSEException
import com.nimbusds.jose.JOSEObjectType
import com.nimbusds.jose.JWSAlgorithm
import com.nimbusds.jose.JWSHeader
import com.nimbusds.jose.crypto.MACSigner
import com.nimbusds.jwt.JWT
import com.nimbusds.jwt.JWTClaimsSet
import com.nimbusds.jwt.SignedJWT
import java.time.Instant
import java.util.Date

class SignedGuestAccessTokens(
    key: ByteArray,
) : GuestAccessTokens {
    private val signer: MACSigner

    init {
        require(key.size >= 32) { "Guest access key must contain at least 32 bytes" }
        signer = MACSigner(key.copyOf())
    }

    override fun issue(
        reservationId: String,
        accommodationId: String,
        issuedAt: Instant,
        expiresAt: Instant,
        startsAt: Instant,
    ): String {
        require(reservationId.isNotBlank() && accommodationId.isNotBlank())
        val claims =
            JWTClaimsSet
                .Builder()
                .issuer("stayflow")
                .audience("stayflow-api")
                .subject(reservationId)
                .claim("subject_type", "GUEST")
                .issueTime(Date.from(issuedAt))
                .notBeforeTime(Date.from(startsAt))
                .expirationTime(Date.from(expiresAt))
                .build()
        return try {
            SignedJWT(JWSHeader.Builder(JWSAlgorithm.HS256).type(JOSEObjectType.JWT).build(), claims)
                .also { it.sign(signer) }
                .serialize()
        } catch (_: JOSEException) {
            throw GuestCredentialUnavailable()
        }
    }
}
