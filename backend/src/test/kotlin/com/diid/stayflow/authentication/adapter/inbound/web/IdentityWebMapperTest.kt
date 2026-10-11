package com.diid.stayflow.authentication.adapter.inbound.web

import com.diid.stayflow.authentication.adapter.inbound.web.mapper.IdentityWebMapper
import com.diid.stayflow.authentication.application.result.SignInResult
import com.diid.stayflow.authentication.application.result.TokenResult
import com.fasterxml.jackson.databind.SerializationFeature
import com.fasterxml.jackson.databind.json.JsonMapper
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class IdentityWebMapperTest {
    private val now = Instant.parse("2026-09-10T18:00:00Z")
    private val mapper = IdentityWebMapper(Clock.fixed(now, ZoneOffset.UTC))
    private val json =
        JsonMapper
            .builder()
            .addModule(JavaTimeModule())
            .disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS)
            .build()
    private val tokens = TokenResult("access", "refresh", now.plusSeconds(600))

    @Test
    fun `refresh exposes server time and access expiry independently of duty`() {
        val response = json.valueToTree<com.fasterxml.jackson.databind.JsonNode>(mapper.toResponse(tokens))
        assertEquals(now.toString(), response["serverTime"].asText())
        assertEquals(tokens.expiresAt.toString(), response["expiresAt"].asText())
        assertEquals(false, response.has("workShift"))
    }

    @Test
    fun `authenticated sign in and OTP verification expose the same time reference`() {
        val response = mapper.toResponse(SignInResult.Authenticated(tokens))
        assertEquals(now, response.serverTime)
        assertEquals(tokens.expiresAt, response.expiresAt)
        assertEquals("AUTHENTICATED", response.status)
    }
}
