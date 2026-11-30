package com.diid.stayflow.analytic

import com.diid.stayflow.analytic.infrastructure.config.AnalyticConfiguration
import com.fasterxml.jackson.core.JsonGenerator
import com.fasterxml.jackson.databind.JsonSerializer
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.SerializerProvider
import com.fasterxml.jackson.databind.ser.ResolvableSerializer
import com.fasterxml.jackson.databind.ser.SerializerCache
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.nio.file.Path
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock
import kotlin.io.path.readText
import kotlin.system.exitProcess

class AnalyticDispatchExecutorTest {
    @TempDir lateinit var temporary: Path

    @Test
    fun `dispatch and HTTP serialization progress when a reflection waiter must resume`() {
        val output = temporary.resolve("dispatch.txt")
        // A separate JVM fixes carrier parallelism and confines a regression's deadlocked threads.
        val process =
            ProcessBuilder(
                Path.of(System.getProperty("java.home"), "bin", "java").toString(),
                "-Djdk.virtualThreadScheduler.parallelism=2",
                "-Djdk.virtualThreadScheduler.maxPoolSize=2",
                "-cp",
                System.getProperty("surefire.test.class.path", System.getProperty("java.class.path")),
                AnalyticDispatchProgressProbe::class.java.name,
            ).redirectErrorStream(true).redirectOutput(output.toFile()).start()
        try {
            assertTrue(process.waitFor(20, TimeUnit.SECONDS), "Dispatch JVM did not finish: ${output.readText()}")
            assertEquals(0, process.exitValue(), output.readText())
        } finally {
            process.destroyForcibly()
            assertTrue(process.waitFor(5, TimeUnit.SECONDS), "Dispatch JVM did not stop")
        }
    }
}

/** Reduced JDK 21 lock handoff from the cold check-in dump, using Jackson's real synchronized cache. */
object AnalyticDispatchProgressProbe {
    @JvmStatic
    fun main(args: Array<String>) {
        val outcome = runCatching { verifyProgress() }
        outcome.exceptionOrNull()?.printStackTrace()
        exitProcess(if (outcome.isSuccess) 0 else 1)
    }

    private fun verifyProgress() {
        val sender = AnalyticConfiguration().analyticDispatchExecutor(8)
        val reflection = ReentrantLock()
        val cache = SerializerCache()
        val first = AtomicReference<Thread>()
        val resolving = CountDownLatch(1)
        val responseDone = CountDownLatch(1)
        val serializer =
            object : JsonSerializer<Any>(), ResolvableSerializer {
                override fun serialize(
                    value: Any,
                    generator: JsonGenerator,
                    provider: SerializerProvider,
                ) = Unit

                override fun resolve(provider: SerializerProvider) {
                    resolving.countDown()
                    reflection.withLock { }
                }
            }
        reflection.lock()
        try {
            // First in the AQS queue; a virtual worker unmounts here before Jackson pins all carriers.
            val event =
                sender.submit {
                    first.set(Thread.currentThread())
                    reflection.withLock { }
                }
            awaitCondition { first.get()?.let(reflection::hasQueuedThread) == true }
            val response =
                Thread.ofPlatform().daemon().start {
                    cache.addAndResolveNonTypedSerializer(Any::class.java, serializer, ObjectMapper().serializerProvider)
                    responseDone.countDown()
                }
            check(resolving.await(5, TimeUnit.SECONDS))
            awaitCondition { reflection.hasQueuedThread(response) }
            val contenders = List(2) { AtomicReference<Thread>() }
            val deliveries =
                contenders.map { thread ->
                    sender.submit {
                        thread.set(Thread.currentThread())
                        cache.size()
                    }
                }
            awaitCondition { contenders.all { it.get()?.state == Thread.State.BLOCKED } }
            // Unlock unparks the first waiter. On virtual workers it cannot acquire a carrier, so the
            // HTTP response behind it cannot resume or release the cache that pins those carriers.
            reflection.unlock()
            event.get(5, TimeUnit.SECONDS)
            check(responseDone.await(5, TimeUnit.SECONDS))
            deliveries.forEach { it.get(5, TimeUnit.SECONDS) }
        } finally {
            if (reflection.isHeldByCurrentThread) reflection.unlock()
            sender.shutdownNow()
        }
    }

    private fun awaitCondition(condition: () -> Boolean) {
        val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5)
        while (!condition()) {
            check(System.nanoTime() < deadline) { "Lock ordering was not established" }
            Thread.yield()
        }
    }
}
