package com.diid.stayflow.authentication.adapter.outbound.security

import com.diid.stayflow.authentication.application.port.outbound.IdentityTokens
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.authentication.domain.model.AccessGrant
import com.diid.stayflow.authentication.domain.model.GuestAccessGrant
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.model.SubjectType
import com.diid.stayflow.authentication.domain.model.VerifiedAccessGrant
import com.nimbusds.jose.JWSAlgorithm
import com.nimbusds.jose.JWSHeader
import com.nimbusds.jose.crypto.MACSigner
import com.nimbusds.jose.crypto.MACVerifier
import com.nimbusds.jwt.JWTClaimsSet
import com.nimbusds.jwt.SignedJWT
import java.time.Clock
import java.util.Date

/** Verifies direct Guest access with the Reservation key and session access with the human key. */
class SignedIdentityTokens(
    private val accessKey: ByteArray,
    private val guestKey: ByteArray,
    private val clock: Clock,
) : IdentityTokens {
    init {
        require(accessKey.size >= 32 && guestKey.size >= 32) { "Access keys must contain at least 32 random bytes" }
        require(!accessKey.contentEquals(guestKey)) { "Human and guest access signing keys must differ" }
    }

    override fun issueAccess(grant: AccessGrant): String {
        val claims =
            JWTClaimsSet
                .Builder()
                .issuer("stayflow")
                .audience("stayflow-api")
                .subject(grant.subject.id)
                .claim("subject_type", grant.subject.type.name)
                .claim("accommodation_id", grant.subject.accommodationId)
                .claim("session_id", grant.sessionId)
                .issueTime(Date.from(clock.instant()))
                .expirationTime(Date.from(grant.expiresAt))
                .build()
        return SignedJWT(JWSHeader(JWSAlgorithm.HS256), claims).also { it.sign(MACSigner(accessKey)) }.serialize()
    }

    override fun readAccess(token: String): VerifiedAccessGrant {
        try {
            if (token.length > 8192) throw IllegalArgumentException()
            val jwt = SignedJWT.parse(token)
            if (jwt.header.algorithm != JWSAlgorithm.HS256) throw IllegalArgumentException()
            val claims = jwt.jwtClaimsSet
            // This untrusted discriminator selects exactly one key; no fallback to another signer is allowed.
            val type = SubjectType.valueOf(claims.getStringClaim("subject_type"))
            val key =
                when (type) {
                    SubjectType.GUEST -> guestKey
                    SubjectType.OWNER, SubjectType.STAFF, SubjectType.AGENCY, SubjectType.ADMIN -> accessKey
                }
            if (!jwt.verify(MACVerifier(key))) throw IllegalArgumentException()
            if (claims.issuer != "stayflow" || claims.audience != listOf("stayflow-api") ||
                claims.expirationTime == null ||
                claims.notBeforeTime?.toInstant()?.isAfter(clock.instant()) == true ||
                claims.issueTime == null ||
                claims.issueTime.toInstant().isAfter(clock.instant().plusSeconds(30))
            ) {
                throw IllegalArgumentException()
            }
            val expired = !claims.expirationTime.toInstant().isAfter(clock.instant())
            if (expired && type != SubjectType.GUEST) throw IllegalArgumentException()
            return when (type) {
                SubjectType.GUEST -> {
                    require(!claims.claims.containsKey("session_id")) { "Guest access cannot reference a human session" }
                    // A Guest token lives as long as its stay; its expiry is the planned check-out, which a guest still in
                    // house outlives (REQ-05), so authentication checks the stay itself, also past that expiry.
                    GuestAccessGrant(
                        requireNotNull(claims.subject),
                        claims.expirationTime.toInstant(),
                        claims.getStringClaim("accommodation_id"),
                        claims.issueTime.toInstant(),
                    )
                }

                SubjectType.OWNER, SubjectType.STAFF, SubjectType.AGENCY, SubjectType.ADMIN -> {
                    AccessGrant(
                        requireNotNull(claims.getStringClaim("session_id")),
                        Subject(type, requireNotNull(claims.subject), claims.getStringClaim("accommodation_id")),
                        claims.expirationTime.toInstant(),
                    )
                }
            }
        } catch (failure: IdentityAuthenticationException) {
            throw failure
        } catch (_: Exception) {
            throw IdentityAuthenticationException()
        }
    }
}
