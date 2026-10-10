package com.diid.stayflow.notification

import com.diid.stayflow.notification.adapter.outbound.persistence.JdbcGuestWebPushRepository
import com.diid.stayflow.notification.domain.model.GuestWebPushDelivery
import com.diid.stayflow.notification.domain.model.GuestWebPushDevice
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.datasource.DataSourceTransactionManager
import org.springframework.jdbc.datasource.DriverManagerDataSource
import org.springframework.transaction.support.TransactionTemplate
import java.nio.file.Files
import java.nio.file.Path
import java.time.Instant
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@org.junit.jupiter.api.Tag("integration")
class GuestWebPushRepositoryPostgresTest {
    private val now = Instant.parse("2026-10-14T00:00:00Z")

    private fun device(
        session: String,
        hash: Char = 'a',
    ) = GuestWebPushDevice(session, "upgrade-hotel", "future", hash.toString().repeat(64), "encrypted", "vi")

    private fun delivery(
        id: String,
        session: String = "one",
        message: String = id,
    ) = GuestWebPushDelivery(id, session, "upgrade-hotel", "future", "channel", message, now, now, now.plusSeconds(60))

    private fun database(test: (JdbcGuestWebPushRepository, TransactionTemplate, JdbcTemplate) -> Unit) {
        val schema = "webpush_" + UUID.randomUUID().toString().replace("-", "")
        val url = System.getenv("AUTH_TEST_DATABASE_URL")
        val source =
            DriverManagerDataSource(
                url + (if (url.contains('?')) "&" else "?") + "currentSchema=$schema",
                System.getenv("AUTH_TEST_DATABASE_USERNAME"),
                System.getenv("AUTH_TEST_DATABASE_PASSWORD"),
            )
        val jdbc = JdbcTemplate(source)
        try {
            fun migrate(target: String) =
                Flyway
                    .configure()
                    .dataSource(source)
                    .schemas(schema)
                    .defaultSchema(schema)
                    .locations("filesystem:src/main/resources/db/migration")
                    .target(target)
                    .load()
                    .migrate()
            migrate("0.0.0")
            jdbc.execute(Files.readString(Path.of("src/test/resources/db/seed_v0_0_0_upgrade.sql")))
            migrate("0.1.7")
            listOf("one", "two").forEach { id ->
                jdbc.update(
                    """insert into auth_guest_device_sessions
                        (id,token_hash,reservation_id,accommodation_id,origin,token_expires_at,expires_at,created_at)
                        values(?,?,'future','upgrade-hotel','https://guest.example.test',now()+interval '1 day',now()+interval '1 day',now())""",
                    id,
                    "hash-$id",
                )
            }
            test(JdbcGuestWebPushRepository(jdbc), TransactionTemplate(DataSourceTransactionManager(source)), jdbc)
        } finally {
            jdbc.execute("drop schema if exists $schema cascade")
        }
    }

    @Test fun `endpoint transfer cancels previous session and same session endpoint rotation cancels queued messages`() =
        database { repository, tx, _ ->
            tx.executeWithoutResult {
                repository.saveDevice(device("one"))
                repository.enqueue(delivery("old"))
                repository.saveDevice(device("two"))
                assertNull(repository.device("one"))
                assertEquals("CANCELLED", repository.delivery("old")?.status)
                repository.enqueue(delivery("rotated", "two"))
                repository.saveDevice(device("two", 'b'))
                assertEquals("CANCELLED", repository.delivery("rotated")?.status)
                assertEquals("b".repeat(64), repository.device("two")?.endpointHash)
                repository.enqueue(delivery("removed", "two"))
                repository.removeDevice("two")
                assertNull(repository.device("two"))
                assertEquals("CANCELLED", repository.delivery("removed")?.status)
            }
        }

    @Test fun `acknowledgement before enqueue suppresses push while duplicate messages and other sessions remain isolated`() =
        database { repository, tx, _ ->
            tx.executeWithoutResult {
                repository.saveDevice(device("one"))
                repository.saveDevice(device("two", 'b'))
                repository.acknowledge("one", setOf("seen"), now)
                repository.enqueue(delivery("suppressed", message = "seen"))
                assertNull(repository.delivery("suppressed"))
                repository.enqueue(delivery("other-device", "two", "seen"))
                assertNotNull(repository.delivery("other-device"))
                repository.enqueue(delivery("first", message = "same"))
                repository.enqueue(delivery("duplicate", message = "same"))
                assertNull(repository.delivery("duplicate"))
                repository.acknowledge("one", setOf("same"), now)
                assertEquals("ACKNOWLEDGED", repository.delivery("first")?.status)
                repository.enqueue(delivery("wrong-scope").copy(reservationId = "other-stay"))
                assertNull(repository.delivery("wrong-scope"))
                repository.enqueue(delivery("missing", "missing"))
                assertNull(repository.delivery("missing"))
            }
        }

    @Test fun `due ordering retries and bounded retention preserve pending work and opaque terminal history`() =
        database { repository, tx, jdbc ->
            tx.executeWithoutResult {
                repository.saveDevice(device("one"))
                repository.enqueue(delivery("b"))
                repository.enqueue(delivery("a"))
                assertEquals(listOf("a", "b"), repository.dueIds(now, 10))
                repository.retry("a", now.plusSeconds(10))
                assertEquals(1, repository.delivery("a")?.attempts)
                assertEquals(listOf("b"), repository.dueIds(now, 10))
                repository.finish("b", "SENT")
                repository.acknowledge("one", setOf("seen"), now)
                repository.prune(now.plusSeconds(301))
                assertNotNull(repository.delivery("b"))
                assertEquals(0, jdbc.queryForObject("select count(*) from notification_guest_web_push_acknowledgements", Int::class.java))
                repository.prune(now.plusSeconds(86461))
                assertNull(repository.delivery("b"))
                assertNotNull(repository.delivery("a"))
            }
        }

    @Test fun `concurrent acknowledgement commits before blocked enqueue and suppresses delivery`() =
        database { repository, tx, _ ->
            tx.executeWithoutResult { repository.saveDevice(device("one")) }
            val acknowledged = CountDownLatch(1)
            val release = CountDownLatch(1)
            val enqueueStarted = CountDownLatch(1)
            val executor = Executors.newFixedThreadPool(2)
            try {
                val ack =
                    executor.submit {
                        tx.executeWithoutResult {
                            repository.acknowledge("one", setOf("race"), now)
                            acknowledged.countDown()
                            check(release.await(10, TimeUnit.SECONDS))
                        }
                    }
                check(acknowledged.await(10, TimeUnit.SECONDS))
                val enqueue =
                    executor.submit {
                        tx.executeWithoutResult {
                            enqueueStarted.countDown()
                            repository.enqueue(delivery("race"))
                        }
                    }
                check(enqueueStarted.await(10, TimeUnit.SECONDS))
                release.countDown()
                ack.get(10, TimeUnit.SECONDS)
                enqueue.get(10, TimeUnit.SECONDS)
                assertNull(repository.delivery("race"))
            } finally {
                release.countDown()
                executor.shutdownNow()
            }
        }

    @Test fun `delivery skip locked does not block another dispatcher`() =
        database { repository, tx, _ ->
            tx.executeWithoutResult {
                repository.saveDevice(device("one"))
                repository.enqueue(delivery("locked"))
            }
            val locked = CountDownLatch(1)
            val release = CountDownLatch(1)
            val executor = Executors.newSingleThreadExecutor()
            try {
                val worker =
                    executor.submit {
                        tx.executeWithoutResult {
                            assertNotNull(repository.delivery("locked", true))
                            locked.countDown()
                            check(release.await(10, TimeUnit.SECONDS))
                        }
                    }
                check(locked.await(10, TimeUnit.SECONDS))
                tx.executeWithoutResult { assertNull(repository.delivery("locked", true)) }
                release.countDown()
                worker.get(10, TimeUnit.SECONDS)
            } finally {
                release.countDown()
                executor.shutdownNow()
            }
        }
}
