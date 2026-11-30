package com.diid.stayflow.communication.application

import com.diid.stayflow.communication.application.command.ProvisionDefaultChannelsCommand
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.application.service.CommunicationBoundary
import com.diid.stayflow.communication.application.service.ProvisionDefaultChannelsService
import com.diid.stayflow.communication.domain.model.Channel
import com.diid.stayflow.communication.domain.port.outbound.ChannelRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

/** R7-android-25: a new hotel starts with its default channels instead of an empty list. */
class ProvisionDefaultChannelsServiceTest {
    private val now = Instant.parse("2026-10-05T03:00:00Z")
    private val rows = mutableListOf<Channel>()
    private val channels =
        object : ChannelRepository {
            override fun find(
                id: String,
                lock: Boolean,
            ) = rows.find { it.id == id }

            override fun findScoped(
                accommodationId: String,
                id: String,
                lock: Boolean,
            ) = rows.find { it.id == id && it.accommodationId == accommodationId }

            override fun findTask(taskId: String) = rows.find { it.taskId == taskId }

            override fun list(
                accommodationId: String,
                afterId: String?,
                limit: Int,
            ) = rows.filter { it.accommodationId == accommodationId }.take(limit)

            override fun save(channel: Channel) = channel.also { rows += it }
        }
    private val work =
        object : CommunicationUnitOfWork {
            override fun <T> execute(block: () -> T) = block()

            override fun afterRollback(action: () -> Unit) = Unit
        }
    private val provision = ProvisionDefaultChannelsService(channels, work, CommunicationBoundary(), Clock.fixed(now, ZoneOffset.UTC))

    @Test fun `a new hotel gets front desk, housekeeping and whole-hotel channels in that order`() {
        assertEquals(3, provision.execute(ProvisionDefaultChannelsCommand("hotel")))

        assertEquals(listOf("Lễ tân", "Buồng phòng", "Toàn khách sạn"), rows.map { it.name })
        assertEquals(listOf(1, 2, 3), rows.map { it.sortOrder })
        assertTrue(rows.all { it.accommodationId == "hotel" && it.active && it.taskId == null && it.createdByStaffId == null })
        assertEquals(3, rows.map { it.id }.toSet().size)
    }

    @Test fun `a hotel that already has a channel keeps its own and gains none`() {
        rows += Channel.createInternal("own", "hotel", "Ca đêm", null, 1, "manager", now)

        assertEquals(0, provision.execute(ProvisionDefaultChannelsCommand("hotel")))
        assertEquals(3, provision.execute(ProvisionDefaultChannelsCommand("other-hotel")))

        assertEquals(listOf("Ca đêm"), rows.filter { it.accommodationId == "hotel" }.map { it.name })
    }
}
