package com.diid.stayflow.support.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.port.inbound.ReadActorContextUseCase
import com.diid.stayflow.authentication.application.result.ActorContextResult
import com.diid.stayflow.support.application.port.outbound.SupportSenderRef
import com.diid.stayflow.support.domain.model.TicketSender
import com.diid.stayflow.support.domain.model.TicketSenderType
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Test

class IdentitySupportSendersAdapterTest {
    @Test fun `staff contacts never cross hotels or use an unscoped lookup`() {
        val adapter =
            IdentitySupportSendersAdapter(
                ReadActorContextUseCase { query ->
                    if (query.accommodationId == "hotel-a") {
                        ActorContextResult("STAFF", query.id, "hotel-a", "sender@example.test", true, "Sender", "0901234567")
                    } else {
                        null
                    }
                },
            )
        val sender = TicketSender(TicketSenderType.STAFF, "same-id")
        val own = SupportSenderRef(sender, "hotel-a")
        val foreign = SupportSenderRef(sender, "hotel-b")
        val unscoped = SupportSenderRef(sender, null)
        val result = adapter.contacts(setOf(own, foreign, unscoped))
        assertEquals("sender@example.test", result[own]?.email)
        assertFalse(result.containsKey(foreign))
        assertFalse(result.containsKey(unscoped))
    }

    @Test fun `agency authors resolve as individuals instead of organization contacts`() {
        val adapter =
            IdentitySupportSendersAdapter(
                ReadActorContextUseCase { query ->
                    assertEquals("AGENCY", query.type)
                    assertEquals("person-a", query.id)
                    ActorContextResult("AGENCY", query.id, null, "person@example.test", true, "Consultant", "0901234567")
                },
            )
        val sender = SupportSenderRef(TicketSender(TicketSenderType.AGENCY, "person-a"), null)
        assertEquals("Consultant", adapter.contacts(setOf(sender))[sender]?.name)
    }
}
