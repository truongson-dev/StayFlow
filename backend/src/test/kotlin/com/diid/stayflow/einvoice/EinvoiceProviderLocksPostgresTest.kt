package com.diid.stayflow.einvoice

import com.diid.stayflow.einvoice.adapter.outbound.persistence.JdbcEinvoiceProviderLocks
import com.diid.stayflow.einvoice.domain.exception.EinvoiceFailure
import com.diid.stayflow.einvoice.domain.exception.EinvoiceFailureKind
import com.zaxxer.hikari.HikariDataSource
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.jdbc.core.JdbcTemplate
import java.time.Duration
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@Tag("integration")
class EinvoiceProviderLocksPostgresTest {
    @Test fun `callers waiting for a serial keep no pooled connection and stay one at a time`() {
        pool(size = 4).use { pool ->
            val locks = JdbcEinvoiceProviderLocks(pool, wait = Duration.ofSeconds(10))
            val holding = CountDownLatch(1)
            val release = CountDownLatch(1)
            val active = AtomicInteger()
            val most = AtomicInteger()
            val done = AtomicInteger()
            val threads = Executors.newFixedThreadPool(21)
            try {
                threads.submit { locks.withLock("hotel-a", "1C26TAA") { hold(holding, release) } }
                assertTrue(holding.await(5, TimeUnit.SECONDS))
                val waiters =
                    (1..20).map {
                        threads.submit {
                            locks.withLock("hotel-a", "1C26TAA") {
                                most.accumulateAndGet(active.incrementAndGet(), ::maxOf)
                                Thread.sleep(5)
                                active.decrementAndGet()
                            }
                            done.incrementAndGet()
                        }
                    }
                Thread.sleep(300)

                // Twenty waiters on a pool of four: unrelated work and other serials still get a connection at once.
                assertEquals(1, JdbcTemplate(pool).queryForObject("SELECT 1", Int::class.java))
                assertEquals("other", locks.withLock("hotel-a", "1C26TBB") { "other" })
                assertEquals("other", locks.withLock("hotel-b", "1C26TAA") { "other" })
                assertEquals(0, done.get())

                release.countDown()
                waiters.forEach { it.get(10, TimeUnit.SECONDS) }
                assertEquals(20, done.get())
                assertEquals(1, most.get())
            } finally {
                release.countDown()
                threads.shutdownNow()
            }
        }
    }

    @Test fun `a caller that cannot get the serial in time gets the e-invoice conflict on this or another instance`() {
        pool(size = 4).use { pool ->
            val blue = JdbcEinvoiceProviderLocks(pool, wait = Duration.ofMillis(300), retry = Duration.ofMillis(50))
            val green = JdbcEinvoiceProviderLocks(pool, wait = Duration.ofMillis(300), retry = Duration.ofMillis(50))
            val holding = CountDownLatch(1)
            val release = CountDownLatch(1)
            val threads = Executors.newSingleThreadExecutor()
            try {
                val holder = threads.submit { blue.withLock("hotel-a", "1C26TAA") { hold(holding, release) } }
                assertTrue(holding.await(5, TimeUnit.SECONDS))

                listOf(blue, green).forEach { instance ->
                    val failure = assertThrows(EinvoiceFailure::class.java) { instance.withLock("hotel-a", "1C26TAA") { "late" } }
                    assertEquals("EINVOICE_CONFLICT", failure.code)
                    assertEquals(EinvoiceFailureKind.CONFLICT, failure.kind)
                }

                release.countDown()
                holder.get(5, TimeUnit.SECONDS)
                assertEquals("next", green.withLock("hotel-a", "1C26TAA") { "next" })
                assertEquals("again", blue.withLock("hotel-a", "1C26TAA") { "again" })
            } finally {
                release.countDown()
                threads.shutdownNow()
            }
        }
    }

    private fun hold(
        holding: CountDownLatch,
        release: CountDownLatch,
    ) {
        holding.countDown()
        release.await()
    }

    private fun pool(size: Int) =
        HikariDataSource().apply {
            jdbcUrl = System.getenv("AUTH_TEST_DATABASE_URL")
            username = System.getenv("AUTH_TEST_DATABASE_USERNAME")
            password = System.getenv("AUTH_TEST_DATABASE_PASSWORD")
            maximumPoolSize = size
            connectionTimeout = 1_000
        }
}
