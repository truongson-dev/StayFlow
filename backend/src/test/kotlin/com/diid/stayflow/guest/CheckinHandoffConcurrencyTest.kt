package com.diid.stayflow.guest

import com.diid.stayflow.guest.adapter.outbound.realtime.CheckinHandoffSseConnections
import com.diid.stayflow.guest.application.command.GuestActor
import com.diid.stayflow.guest.application.port.outbound.CheckinHandoffSink
import com.diid.stayflow.guest.application.result.CheckinHandoffResult
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger

class CheckinHandoffConcurrencyTest {
    private val actor = GuestActor("STAFF", "desk", "hotel")
    private val event = CheckinHandoffResult("event", "hotel", "group", "AB12CD", Instant.EPOCH)

    @Test fun `concurrent senders and heartbeats serialize each connection without dropping accepted events`() {
        val connections = CheckinHandoffSseConnections()
        val inFlight = AtomicInteger()
        val maxInFlight = AtomicInteger()
        val received = AtomicInteger()
        val sink =
            object : ConcurrentSink() {
                private fun frame() {
                    val active = inFlight.incrementAndGet()
                    maxInFlight.accumulateAndGet(active, ::maxOf)
                    Thread.yield()
                    inFlight.decrementAndGet()
                }

                override fun send(event: CheckinHandoffResult) {
                    frame()
                    received.incrementAndGet()
                }

                override fun pulse(ready: Boolean) = frame()
            }
        connections.register("hotel", actor, sink)
        val pool = Executors.newFixedThreadPool(5)
        val start = CountDownLatch(1)
        try {
            val sends =
                (1..4).map {
                    pool.submit<Int> {
                        assertTrue(start.await(5, TimeUnit.SECONDS))
                        (1..100).sumOf { connections.publish("hotel", actor, event) }
                    }
                }
            val heartbeat =
                pool.submit {
                    assertTrue(start.await(5, TimeUnit.SECONDS))
                    repeat(100) { connections.pulse() }
                }
            start.countDown()
            assertEquals(400, sends.sumOf { it.get(10, TimeUnit.SECONDS) })
            heartbeat.get(10, TimeUnit.SECONDS)
            assertEquals(400, received.get())
            assertEquals(1, maxInFlight.get())
        } finally {
            pool.shutdownNow()
            sink.close()
        }
    }

    @Test fun `disconnect racing an in flight send completes and removes the desk`() {
        val connections = CheckinHandoffSseConnections()
        val sending = CountDownLatch(1)
        val finishSend = CountDownLatch(1)
        val disconnecting = CountDownLatch(1)
        val sink =
            object : ConcurrentSink() {
                override fun send(event: CheckinHandoffResult) {
                    sending.countDown()
                    assertTrue(finishSend.await(5, TimeUnit.SECONDS))
                }

                override fun close() {
                    disconnecting.countDown()
                    super.close()
                }
            }
        connections.register("hotel", actor, sink)
        val pool = Executors.newFixedThreadPool(2)
        try {
            val published = pool.submit<Int> { connections.publish("hotel", actor, event) }
            assertTrue(sending.await(5, TimeUnit.SECONDS))
            val disconnected = pool.submit { sink.close() }
            assertTrue(disconnecting.await(5, TimeUnit.SECONDS))
            finishSend.countDown()
            assertEquals(1, published.get(5, TimeUnit.SECONDS))
            disconnected.get(5, TimeUnit.SECONDS)
            assertEquals(0, connections.publish("hotel", actor, event))
        } finally {
            finishSend.countDown()
            pool.shutdownNow()
            sink.close()
        }
    }

    private open class ConcurrentSink : CheckinHandoffSink {
        private val closed = AtomicBoolean()
        private val actions = CopyOnWriteArrayList<() -> Unit>()

        override fun send(event: CheckinHandoffResult) = Unit

        override fun pulse(ready: Boolean) = Unit

        override fun onClose(action: () -> Unit) {
            actions.add(action)
            if (closed.get() && actions.remove(action)) action()
        }

        override fun close() {
            if (closed.compareAndSet(false, true)) {
                actions.forEach { if (actions.remove(it)) it() }
            }
        }
    }
}
