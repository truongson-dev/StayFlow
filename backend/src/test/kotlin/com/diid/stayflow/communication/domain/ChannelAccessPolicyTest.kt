package com.diid.stayflow.communication.domain

import com.diid.stayflow.communication.domain.exception.CommunicationFailure
import com.diid.stayflow.communication.domain.model.Channel
import com.diid.stayflow.communication.domain.model.CommunicationActor
import com.diid.stayflow.communication.domain.model.CommunicationActorKind
import com.diid.stayflow.communication.domain.service.ChannelAccessPolicy
import com.diid.stayflow.communication.domain.service.CheckoutChatAccess
import com.diid.stayflow.communication.domain.service.CommunicationScopePolicy
import com.diid.stayflow.communication.domain.service.TaskChatAccess
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant

class ChannelAccessPolicyTest {
    private val now = Instant.parse("2026-09-06T12:00:00Z")
    private val channel = Channel.createTask("c", "hotel", "task", "Guest chat", now)
    private val policy = ChannelAccessPolicy()
    private val task = TaskChatAccess("hotel", "stay", "assignee", false)

    private fun staff(id: String) = CommunicationActor(CommunicationActorKind.STAFF, id, "hotel")

    private val owner = CommunicationActor(CommunicationActorKind.OWNER, "owner", null)

    @Test fun `task chat is open to reservation, current assignee and the hotel administrators only`() {
        policy.requireWrite(staff("assignee"), channel, task)
        policy.requireWrite(CommunicationActor(CommunicationActorKind.GUEST, "stay", "hotel"), channel, task)
        listOf(
            staff("pool"),
            staff("reception"),
            owner,
            CommunicationActor(CommunicationActorKind.GUEST, "other-stay", "hotel"),
        ).forEach {
            assertThrows(CommunicationFailure::class.java) { policy.requireRead(it, channel, task) }
            assertThrows(CommunicationFailure::class.java) { policy.requireWrite(it, channel, task) }
        }
    }

    @Test fun `an administrator reads and writes every task chat of the hotel but never a guest identity`() {
        listOf(staff("manager"), owner).forEach {
            policy.requireRead(it, channel, task, administrator = true)
            policy.requireWrite(it, channel, task, administrator = true)
        }
        // The administrator fact never opens a chat of another hotel's task, nor makes a guest an administrator.
        assertThrows(CommunicationFailure::class.java) {
            policy.requireRead(staff("manager"), channel, task.copy(accommodationId = "other"), administrator = true)
        }
        assertThrows(CommunicationFailure::class.java) { policy.requireRead(staff("manager"), channel, null, administrator = true) }
        assertThrows(CommunicationFailure::class.java) {
            policy.requireRead(CommunicationActor(CommunicationActorKind.GUEST, "other-stay", "hotel"), channel, task, administrator = true)
        }
    }

    @Test fun `an administrator keeps the read only rule of a finished task chat`() {
        listOf(staff("manager"), owner).forEach {
            policy.requireRead(it, channel.archive(now), task.copy(readOnly = true), administrator = true)
            assertThrows(CommunicationFailure::class.java) {
                policy.requireWrite(it, channel, task.copy(readOnly = true), administrator = true)
            }
            assertThrows(CommunicationFailure::class.java) { policy.requireWrite(it, channel.archive(now), task, administrator = true) }
        }
    }

    @Test fun `terminal and archived channels retain reads but prohibit writes`() {
        policy.requireRead(staff("assignee"), channel.archive(now), task.copy(readOnly = true))
        assertThrows(CommunicationFailure::class.java) { policy.requireWrite(staff("assignee"), channel, task.copy(readOnly = true)) }
        assertThrows(CommunicationFailure::class.java) { policy.requireWrite(staff("assignee"), channel.archive(now), task) }
    }

    @Test fun `voice accepts owner and staff only in active internal channels`() {
        assertThrows(CommunicationFailure::class.java) { policy.requireVoice(staff("assignee"), channel) }
        val internal = Channel.createInternal("internal", "hotel", "Internal", null, 0, null, now)
        policy.requireVoice(staff("one"), internal)
        policy.requireVoice(staff("two"), internal)
        policy.requireWrite(owner, internal, null)
        policy.requireVoice(owner, internal)
        assertThrows(CommunicationFailure::class.java) { policy.requireVoice(owner, internal.archive(now)) }
        assertThrows(CommunicationFailure::class.java) {
            policy.requireVoice(CommunicationActor(CommunicationActorKind.GUEST, "stay", "hotel"), internal)
        }
        assertThrows(CommunicationFailure::class.java) { policy.requireVoice(staff("one"), internal.archive(now)) }
        assertThrows(CommunicationFailure::class.java) { channel.openVoice(now) }
    }

    @Test fun `checkout chat belongs to its guest, responsible receptionist and the hotel administrators only`() {
        val checkoutChannel = Channel.createCheckout("checkout", "hotel", "stay", "Trả phòng", now)
        val checkout = CheckoutChatAccess("hotel", "stay", "reception", false)
        policy.requireWrite(staff("reception"), checkoutChannel, null, checkout)
        policy.requireWrite(CommunicationActor(CommunicationActorKind.GUEST, "stay", "hotel"), checkoutChannel, null, checkout)
        listOf(
            staff("maid"),
            staff("other-reception"),
            CommunicationActor(CommunicationActorKind.GUEST, "other", "hotel"),
            owner,
        ).forEach {
            assertThrows(CommunicationFailure::class.java) { policy.requireRead(it, checkoutChannel, null, checkout) }
        }
        listOf(staff("manager"), owner).forEach {
            policy.requireWrite(it, checkoutChannel, null, checkout, administrator = true)
            assertThrows(CommunicationFailure::class.java) {
                policy.requireRead(it, checkoutChannel, null, checkout.copy(accommodationId = "other"), administrator = true)
            }
            assertThrows(CommunicationFailure::class.java) { policy.requireRead(it, checkoutChannel, null, null, administrator = true) }
            assertThrows(CommunicationFailure::class.java) {
                policy.requireWrite(it, checkoutChannel, null, checkout.copy(readOnly = true), administrator = true)
            }
        }
        assertThrows(CommunicationFailure::class.java) { policy.requireRead(staff("reception"), checkoutChannel, null, null) }
        assertThrows(CommunicationFailure::class.java) {
            policy.requireRead(staff("reception"), checkoutChannel, null, checkout.copy(accommodationId = "other"))
        }
        assertThrows(CommunicationFailure::class.java) {
            policy.requireRead(staff("reception"), checkoutChannel, null, checkout.copy(reservationId = "other"))
        }
    }

    @Test fun `cancelled or replaced checkout retains private history but forbids send and internal controls`() {
        val checkoutChannel = Channel.createCheckout("checkout", "hotel", "stay", "Trả phòng", now)
        val checkout = CheckoutChatAccess("hotel", "stay", "reception", true)
        policy.requireRead(staff("reception"), checkoutChannel, null, checkout)
        assertThrows(CommunicationFailure::class.java) { policy.requireWrite(staff("reception"), checkoutChannel, null, checkout) }
        assertThrows(CommunicationFailure::class.java) { policy.requireVoice(staff("reception"), checkoutChannel) }
        assertThrows(CommunicationFailure::class.java) { checkoutChannel.openVoice(now) }
        assertThrows(CommunicationFailure::class.java) { checkoutChannel.rename("Internal", null, 0, now) }
        assertEquals("stay", checkoutChannel.archive(now).checkoutReservationId)
    }

    @Test fun `shift boundary is exact and only manager role exempts it`() {
        val scopes = CommunicationScopePolicy()
        assertTrue(scopes.canWork(emptySet(), now.minusSeconds(60), now.plusSeconds(1), null, now))
        assertFalse(scopes.canWork(setOf("receptionist"), now.minusSeconds(60), now, null, now))
        assertFalse(scopes.canWork(emptySet(), now.plusSeconds(1), now.plusSeconds(60), null, now))
        assertTrue(scopes.canWork(setOf("manager"), null, null, null, now))
    }

    @Test fun `scope distinguishes off duty from identity tenant and property refusals`() {
        val scopes = CommunicationScopePolicy()

        fun refusal(
            actor: CommunicationActor = staff("staff"),
            active: Boolean = true,
            property: Boolean = true,
        ) = assertThrows(CommunicationFailure::class.java) {
            scopes.require(actor, "hotel", "owner", property, active, false, false)
        }.code
        assertEquals("WORK_SHIFT_REQUIRED", refusal())
        assertEquals("COMMUNICATION_UNAUTHENTICATED", refusal(active = false))
        assertEquals("COMMUNICATION_FORBIDDEN", refusal(property = false))
        assertEquals("COMMUNICATION_FORBIDDEN", refusal(CommunicationActor(CommunicationActorKind.STAFF, "staff", "other")))
        assertEquals("COMMUNICATION_FORBIDDEN", refusal(CommunicationActor(CommunicationActorKind.GUEST, "stay", "hotel")))
        scopes.require(CommunicationActor(CommunicationActorKind.OWNER, "owner", null), "hotel", "owner", true, true, false, false)
        scopes.require(staff("staff"), "hotel", "owner", true, true, false, true)
    }
}
