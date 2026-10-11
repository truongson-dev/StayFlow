package com.diid.stayflow.communication.application

import com.diid.stayflow.communication.application.command.EnsureCheckoutChannelCommand
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.application.result.CommunicationOperationException
import com.diid.stayflow.communication.application.service.CommunicationBoundary
import com.diid.stayflow.communication.application.service.EnsureCheckoutChannelService
import com.diid.stayflow.communication.domain.model.Channel
import com.diid.stayflow.communication.domain.port.outbound.ChannelRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class EnsureCheckoutChannelServiceTest {
    private val now = Instant.parse("2026-10-14T03:00:00Z")
    private val rows = mutableMapOf<String, Channel>()
    private val channels =
        object : ChannelRepository {
            override fun find(
                id: String,
                lock: Boolean,
            ) = rows[id]

            override fun findScoped(
                accommodationId: String,
                id: String,
                lock: Boolean,
            ) = rows[id]?.takeIf {
                it.accommodationId ==
                    accommodationId
            }

            override fun findTask(taskId: String) = rows.values.find { it.taskId == taskId }

            override fun list(
                accommodationId: String,
                afterId: String?,
                limit: Int,
            ) = rows.values
                .filter {
                    it.accommodationId ==
                        accommodationId
                }.take(limit)

            override fun save(channel: Channel) = channel.also { rows[it.id] = it }
        }
    private val work =
        object : CommunicationUnitOfWork {
            override fun <T> execute(block: () -> T) = block()

            override fun afterRollback(action: () -> Unit) = Unit
        }
    private val service = EnsureCheckoutChannelService(channels, work, CommunicationBoundary(), Clock.fixed(now, ZoneOffset.UTC))
    private val command = EnsureCheckoutChannelCommand("request-generation", "hotel", "stay", "Trả phòng")

    @Test fun `same generation is idempotent and a later generation has separate history`() {
        assertEquals(command.channelId, service.execute(command))
        assertEquals(command.channelId, service.execute(command))
        assertEquals(1, rows.size)
        assertEquals("next-request", service.execute(command.copy(channelId = "next-request")))
        assertEquals(2, rows.size)
        assertEquals(setOf("stay"), rows.values.map { it.checkoutReservationId }.toSet())
    }

    @Test fun `existing channel cannot be reused across accommodation reservation or internal scope`() {
        service.execute(command)
        assertThrows(CommunicationOperationException::class.java) { service.execute(command.copy(accommodationId = "other")) }
        assertThrows(CommunicationOperationException::class.java) { service.execute(command.copy(reservationId = "other")) }
        rows[command.channelId] = Channel.createInternal(command.channelId, "hotel", "Private staff", null, 0, null, now)
        assertThrows(CommunicationOperationException::class.java) { service.execute(command) }
    }
}
