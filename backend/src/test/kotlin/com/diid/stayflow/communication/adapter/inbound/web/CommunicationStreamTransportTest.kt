package com.diid.stayflow.communication.adapter.inbound.web

import com.diid.stayflow.communication.adapter.outbound.realtime.CommunicationSseConnections
import com.diid.stayflow.communication.application.command.SubscribeCommunicationStreamCommand
import com.diid.stayflow.communication.application.port.inbound.SubscribeCommunicationStreamUseCase
import org.junit.jupiter.api.Assertions.assertDoesNotThrow
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.test.util.ReflectionTestUtils
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter
import java.io.IOException
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import java.util.function.Consumer

class CommunicationStreamTransportTest {
    private class Transport : SseEmitter() {
        lateinit var completionCallback: Runnable
        lateinit var timeoutCallback: Runnable
        lateinit var errorCallback: Consumer<Throwable>
        val sends = AtomicInteger()
        var completes = 0
        var failSend = false
        var failClose = false
        var beforeSend: () -> Unit = {}

        override fun onCompletion(callback: Runnable) {
            completionCallback = callback
        }

        override fun onTimeout(callback: Runnable) {
            timeoutCallback = callback
        }

        override fun onError(callback: Consumer<Throwable>) {
            errorCallback = callback
        }

        override fun send(builder: SseEventBuilder) {
            beforeSend()
            if (failSend) throw IOException("disconnected")
            sends.incrementAndGet()
        }

        override fun complete() {
            completes++
            if (failClose) error("broken completion")
            completionCallback.run()
        }
    }

    private fun size(registry: CommunicationSseConnections) = (ReflectionTestUtils.getField(registry, "connections") as Map<*, *>).size

    @Test fun `controller delegates subscription with raw bearer and preserves timeout`() {
        var received: SubscribeCommunicationStreamCommand? = null
        val controller = CommunicationStreamController(SubscribeCommunicationStreamUseCase { command, _ -> received = command })
        val response = controller.stream("hotel", "channel", "Bearer token")
        val emitter = requireNotNull(response.body)
        assertEquals(SubscribeCommunicationStreamCommand("hotel", "channel", "token"), received)
        assertEquals("no-store, no-transform", response.headers.cacheControl)
        assertEquals("no", response.headers.getFirst("X-Accel-Buffering"))
        assertEquals(30 * 60 * 1000L, emitter.timeout)
        emitter.complete()
    }

    @Test fun `completion timeout and error remove subscriptions and prevent further sends`() {
        for (disconnect in listOf<(Transport) -> Unit>(
            { it.completionCallback.run() },
            { it.timeoutCallback.run() },
            { it.errorCallback.accept(IOException()) },
        )) {
            val registry = CommunicationSseConnections()
            val transport = Transport()
            registry.register("hotel", "channel", CommunicationSseSink(transport))
            assertEquals(1, transport.sends.get())
            assertEquals(1, size(registry))
            disconnect(transport)
            disconnect(transport)
            registry.publish("hotel", "channel")
            registry.refreshAll()
            assertEquals(0, size(registry))
            assertEquals(1, transport.sends.get())
        }
    }

    @Test fun `disconnect before registration never inserts a dead connection`() {
        val registry = CommunicationSseConnections()
        val transport = Transport()
        val sink = CommunicationSseSink(transport)
        transport.errorCallback.accept(IOException())
        registry.register("hotel", "channel", sink)
        registry.refreshAll()
        assertEquals(0, size(registry))
        assertEquals(0, transport.sends.get())
    }

    @Test fun `failed initial send is removed even if transport completion also fails`() {
        val registry = CommunicationSseConnections()
        val transport =
            Transport().also {
                it.failSend = true
                it.failClose = true
            }
        assertDoesNotThrow { registry.register("hotel", "channel", CommunicationSseSink(transport)) }
        registry.refreshAll()
        assertEquals(0, size(registry))
        assertEquals(1, transport.completes)
    }

    @Test fun `one failed subscriber does not stop matching subscribers or refresh other channels`() {
        val registry = CommunicationSseConnections()
        val broken = Transport()
        val healthy = Transport()
        val unrelated = Transport()
        registry.register("hotel", "channel", CommunicationSseSink(broken))
        registry.register("hotel", "channel", CommunicationSseSink(healthy))
        registry.register("other-hotel", "channel", CommunicationSseSink(unrelated))
        broken.failSend = true
        broken.failClose = true
        assertDoesNotThrow { registry.publish("hotel", "channel") }
        assertEquals(2, healthy.sends.get())
        assertEquals(1, unrelated.sends.get())
        assertEquals(2, size(registry))
        registry.refreshAll()
        assertEquals(3, healthy.sends.get())
        assertEquals(2, unrelated.sends.get())
        assertEquals(1, broken.completes)
    }

    @Test fun `initial resync is retained when publication races registration`() {
        val registry = CommunicationSseConnections()
        val transport = Transport()
        val entered = CountDownLatch(1)
        val release = CountDownLatch(1)
        val publishing = CountDownLatch(1)
        transport.beforeSend = {
            if (transport.sends.get() == 0) {
                entered.countDown()
                check(release.await(5, TimeUnit.SECONDS))
            }
        }
        val executor = Executors.newFixedThreadPool(2)
        try {
            val registration = executor.submit { registry.register("hotel", "channel", CommunicationSseSink(transport)) }
            assertTrue(entered.await(5, TimeUnit.SECONDS))
            val publication =
                executor.submit {
                    publishing.countDown()
                    registry.publish("hotel", "channel")
                }
            assertTrue(publishing.await(5, TimeUnit.SECONDS))
            release.countDown()
            registration.get(5, TimeUnit.SECONDS)
            publication.get(5, TimeUnit.SECONDS)
            assertEquals(2, transport.sends.get())
            transport.completionCallback.run()
            registry.refreshAll()
            assertEquals(0, size(registry))
            assertEquals(2, transport.sends.get())
        } finally {
            release.countDown()
            executor.shutdownNow()
        }
    }
}
