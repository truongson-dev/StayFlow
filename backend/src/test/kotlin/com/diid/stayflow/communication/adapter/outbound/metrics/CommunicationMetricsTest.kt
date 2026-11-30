package com.diid.stayflow.communication.adapter.outbound.metrics

import com.diid.stayflow.shared.infrastructure.metrics.OperationalMetrics
import com.diid.stayflow.shared.infrastructure.metrics.SteppingClock
import io.micrometer.core.instrument.simple.SimpleMeterRegistry
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.datasource.DriverManagerDataSource
import java.sql.Timestamp
import java.time.Duration

class CommunicationMetricsTest {
    private val registry = SimpleMeterRegistry()
    private val clock = SteppingClock()
    private val jdbc =
        JdbcTemplate(DriverManagerDataSource("jdbc:h2:mem:communication-metrics;DB_CLOSE_DELAY=-1", "sa", "")).also {
            it.execute("drop table if exists voice_sessions")
            it.execute(
                "create table voice_sessions (id varchar primary key, channel_id varchar not null, left_at timestamp, last_seen_at timestamp not null)",
            )
        }

    private fun session(
        id: String,
        channel: String,
        left: Boolean = false,
        seenAgo: Duration = Duration.ZERO,
    ) = jdbc.update(
        "insert into voice_sessions(id, channel_id, left_at, last_seen_at) values (?, ?, ?, ?)",
        id,
        channel,
        if (left) Timestamp(0) else null,
        Timestamp.from(clock.instant().minus(seenAgo)),
    )

    @Test fun `messages are counted by the side that sent them`() {
        val counter = MicrometerChatMessageCounter(OperationalMetrics(registry))
        counter.sent(fromGuest = true)
        counter.sent(fromGuest = false)
        counter.sent(fromGuest = false)
        assertEquals(
            1.0,
            registry
                .get("stayflow.chat.messages")
                .tag("sender", "guest")
                .counter()
                .count(),
        )
        assertEquals(
            2.0,
            registry
                .get("stayflow.chat.messages")
                .tag("sender", "staff")
                .counter()
                .count(),
        )
    }

    @Test fun `voice wake-ups are counted as push deliveries on their own channel`() {
        val counter = MicrometerVoiceWakeCounter(OperationalMetrics(registry))
        counter.sent(delivered = true)
        counter.sent(delivered = true)
        counter.sent(delivered = false)

        fun count(result: String) =
            registry
                .get("stayflow.push.deliveries")
                .tags("channel", "apns_ptt", "result", result)
                .counter()
                .count()
        assertEquals(2.0, count("delivered"))
        assertEquals(1.0, count("failed"))
    }

    @Test fun `the gauge has no value until the first refresh, then a room is active while somebody who joined has not left`() {
        val metrics = VoiceRoomMetrics(jdbc, clock)
        metrics.bindTo(registry)
        val gauge = registry.get("stayflow.voice.rooms.active").gauge()
        assertTrue(gauge.value().isNaN())
        session("1", "room-a")
        session("2", "room-a")
        session("3", "room-b")
        session("4", "room-c", left = true)
        metrics.refresh()
        assertEquals(2.0, gauge.value())
    }

    @Test fun `a session whose lease expired does not keep a room active even before it is closed`() {
        val metrics = VoiceRoomMetrics(jdbc, clock)
        metrics.bindTo(registry)
        session("alive", "room-a", seenAgo = Duration.ofSeconds(59))
        session("lost", "room-b", seenAgo = Duration.ofSeconds(61))
        session("expired-edge", "room-c", seenAgo = Duration.ofSeconds(60))
        metrics.refresh()
        assertEquals(1.0, registry.get("stayflow.voice.rooms.active").gauge().value())
    }

    @Test fun `scraping never queries the database, only a refresh does`() {
        val metrics = VoiceRoomMetrics(jdbc, clock)
        metrics.bindTo(registry)
        val gauge = registry.get("stayflow.voice.rooms.active").gauge()
        session("1", "room-a")
        metrics.refresh()
        session("2", "room-b")
        repeat(3) { assertEquals(1.0, gauge.value()) }
        metrics.refresh()
        assertEquals(2.0, gauge.value())
    }

    @Test fun `a failed refresh keeps the last value`() {
        val metrics = VoiceRoomMetrics(jdbc, clock)
        metrics.bindTo(registry)
        session("1", "room-a")
        metrics.refresh()
        jdbc.execute("drop table voice_sessions")
        assertThrows(RuntimeException::class.java) { metrics.refresh() }
        assertEquals(1.0, registry.get("stayflow.voice.rooms.active").gauge().value())
    }
}
