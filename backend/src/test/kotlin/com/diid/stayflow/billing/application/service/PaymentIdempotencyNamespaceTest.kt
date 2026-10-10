package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.domain.exception.BillingFailure
import com.diid.stayflow.billing.domain.model.PaymentIdempotency
import com.diid.stayflow.billing.domain.model.PaymentIdempotencySource
import org.junit.jupiter.api.Assertions.assertDoesNotThrow
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test

class PaymentIdempotencyNamespaceTest {
    @Test fun `identical payload does not make client and internal intents interchangeable`() {
        val client = PaymentIdempotency("guest-cash:order", "same-fingerprint")
        val internal = client.copy(source = PaymentIdempotencySource.INTERNAL)
        assertDoesNotThrow { client.requireSameRequest(client.copy()) }
        assertEquals("BILLING_IDEMPOTENCY_CONFLICT", assertThrows(BillingFailure::class.java) { client.requireSameRequest(internal) }.code)
        assertThrows(BillingFailure::class.java) { internal.requireSameRequest(client) }
    }
}
