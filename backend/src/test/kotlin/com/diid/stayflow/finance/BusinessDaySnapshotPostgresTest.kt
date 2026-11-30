package com.diid.stayflow.finance

import com.diid.stayflow.finance.adapter.outbound.transaction.SnapshotBusinessDayChecks
import com.diid.stayflow.finance.application.port.outbound.BusinessDayIssue
import com.diid.stayflow.finance.application.port.outbound.FinanceBusinessDayChecks
import com.diid.stayflow.finance.application.result.FinanceOperationException
import com.diid.stayflow.finance.application.result.FinanceOperationFailureKind
import com.zaxxer.hikari.HikariConfig
import com.zaxxer.hikari.HikariDataSource
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.datasource.DataSourceTransactionManager
import org.springframework.jdbc.datasource.DriverManagerDataSource
import org.springframework.transaction.TransactionDefinition
import org.springframework.transaction.support.TransactionTemplate
import java.time.Instant
import java.util.UUID
import java.util.concurrent.Callable
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** Real PostgreSQL interleavings; probes stand for the independent Booking and Property read projections. */
@Tag("integration")
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
class BusinessDaySnapshotPostgresTest {
    private fun withDatabase(test: (JdbcTemplate, DataSourceTransactionManager) -> Unit) {
        val schema = "closing_snapshot_" + UUID.randomUUID().toString().replace("-", "")
        val url = System.getenv("AUTH_TEST_DATABASE_URL")
        val source =
            DriverManagerDataSource(
                url + (if (url.contains('?')) "&" else "?") + "currentSchema=$schema",
                System.getenv("AUTH_TEST_DATABASE_USERNAME"),
                System.getenv("AUTH_TEST_DATABASE_PASSWORD"),
            )
        val jdbc = JdbcTemplate(source)
        try {
            jdbc.execute("create schema $schema")
            jdbc.execute("create table occupancy_probe(id text primary key, active_stay boolean not null, room_occupied boolean not null)")
            jdbc.update("insert into occupancy_probe values ('room', true, true)")
            jdbc.execute("create table closing_probe(id text primary key)")
            test(jdbc, DataSourceTransactionManager(source))
        } finally {
            jdbc.execute("drop schema if exists $schema cascade")
        }
    }

    private fun reads(block: (String, Instant) -> List<BusinessDayIssue>) =
        object : FinanceBusinessDayChecks {
            override fun read(
                accommodationId: String,
                cutoff: Instant,
            ) = block(accommodationId, cutoff)
        }

    @Test fun `checkout committed between projections cannot mix occupancy and does not block the writer`() =
        withDatabase { jdbc, manager ->
            val firstRead = CountDownLatch(1)
            val committed = CountDownLatch(1)
            val executor = Executors.newSingleThreadExecutor()
            val writer =
                executor.submit(
                    Callable {
                        check(firstRead.await(10, TimeUnit.SECONDS))
                        TransactionTemplate(manager).executeWithoutResult {
                            jdbc.update("update occupancy_probe set active_stay=false,room_occupied=false where id='room'")
                        }
                        committed.countDown()
                    },
                )
            val observed = mutableListOf<Pair<Boolean, Boolean>>()
            val snapshot =
                SnapshotBusinessDayChecks(
                    reads { hotel, cutoff ->
                        assertEquals("hotel", hotel)
                        assertEquals(Instant.EPOCH, cutoff)
                        val stay = jdbc.queryForObject("select active_stay from occupancy_probe where id='room'", Boolean::class.java)!!
                        firstRead.countDown()
                        assertTrue(committed.await(10, TimeUnit.SECONDS), "Checkout must commit while the snapshot is reading")
                        val room = jdbc.queryForObject("select room_occupied from occupancy_probe where id='room'", Boolean::class.java)!!
                        observed += stay to room
                        if (stay == room) emptyList() else listOf(BusinessDayIssue("roomOccupancy", "room", "101"))
                    },
                    manager,
                )
            try {
                assertTrue(snapshot.read("hotel", Instant.EPOCH).isEmpty())
                writer.get(10, TimeUnit.SECONDS)
                assertTrue(snapshot.read("hotel", Instant.EPOCH).isEmpty())
                assertEquals(listOf(true to true, false to false), observed)
            } finally {
                firstRead.countDown()
                executor.shutdownNow()
                assertTrue(executor.awaitTermination(10, TimeUnit.SECONDS))
            }
        }

    @Test fun `operational snapshot is fresh even inside an older repeatable read accounting transaction`() =
        withDatabase { jdbc, manager ->
            val outer =
                TransactionTemplate(manager).apply {
                    isolationLevel = TransactionDefinition.ISOLATION_REPEATABLE_READ
                }
            val snapshot =
                SnapshotBusinessDayChecks(
                    reads { _, _ ->
                        assertFalse(jdbc.queryForObject("select active_stay from occupancy_probe where id='room'", Boolean::class.java)!!)
                        emptyList()
                    },
                    manager,
                )
            val executor = Executors.newSingleThreadExecutor()
            try {
                outer.executeWithoutResult {
                    assertTrue(jdbc.queryForObject("select active_stay from occupancy_probe where id='room'", Boolean::class.java)!!)
                    executor
                        .submit(
                            Callable {
                                TransactionTemplate(manager).executeWithoutResult {
                                    jdbc.update("update occupancy_probe set active_stay=false,room_occupied=false where id='room'")
                                }
                            },
                        ).get(10, TimeUnit.SECONDS)
                    assertTrue(snapshot.read("hotel", Instant.EPOCH).isEmpty())
                    assertTrue(jdbc.queryForObject("select active_stay from occupancy_probe where id='room'", Boolean::class.java)!!)
                }
            } finally {
                executor.shutdownNow()
                assertTrue(executor.awaitTermination(10, TimeUnit.SECONDS))
            }
        }

    @Test fun `failed projection rolls back the enclosing close and snapshot cannot write operational data`() =
        withDatabase { jdbc, manager ->
            val snapshot =
                SnapshotBusinessDayChecks(
                    reads { _, _ ->
                        jdbc.update("update occupancy_probe set active_stay=false where id='room'")
                        emptyList()
                    },
                    manager,
                )
            val failure =
                assertThrows(FinanceOperationException::class.java) {
                    TransactionTemplate(manager).executeWithoutResult {
                        jdbc.update("insert into closing_probe values ('closed')")
                        snapshot.read("hotel", Instant.EPOCH)
                    }
                }
            assertEquals("FINANCE_UNAVAILABLE", failure.code)
            assertEquals(0, jdbc.queryForObject("select count(*) from closing_probe", Int::class.java))
            assertTrue(jdbc.queryForObject("select active_stay from occupancy_probe where id='room'", Boolean::class.java)!!)
        }

    @Test fun `exhausted connection pool refuses closing within its timeout and rolls back instead of hanging`() =
        withDatabase { jdbc, _ ->
            val source = jdbc.dataSource as DriverManagerDataSource
            val config =
                HikariConfig().apply {
                    jdbcUrl = source.url
                    username = source.username
                    password = source.password
                    maximumPoolSize = 1
                    minimumIdle = 0
                    connectionTimeout = 500
                }
            HikariDataSource(config).use { pool ->
                val manager = DataSourceTransactionManager(pool)
                val pooledJdbc = JdbcTemplate(pool)
                var projected = false
                val snapshot =
                    SnapshotBusinessDayChecks(
                        reads { _, _ ->
                            projected = true
                            emptyList()
                        },
                        manager,
                    )
                val started = System.nanoTime()
                val failure =
                    assertThrows(FinanceOperationException::class.java) {
                        TransactionTemplate(manager).executeWithoutResult {
                            pooledJdbc.update("insert into closing_probe values ('closed')")
                            snapshot.read("hotel", Instant.EPOCH)
                        }
                    }
                assertEquals("FINANCE_UNAVAILABLE", failure.code)
                assertEquals(FinanceOperationFailureKind.UNAVAILABLE, failure.kind)
                assertFalse(projected)
                assertTrue(System.nanoTime() - started < TimeUnit.SECONDS.toNanos(10))
                assertEquals(0, jdbc.queryForObject("select count(*) from closing_probe", Int::class.java))
            }
        }
}
