package com.diid.stayflow.audit

import com.diid.stayflow.audit.adapter.outbound.persistence.JdbcAuditEventRepository
import com.diid.stayflow.audit.adapter.outbound.transaction.SpringAuditUnitOfWork
import com.diid.stayflow.audit.application.command.AuditLinkCommand
import com.diid.stayflow.audit.application.command.RecordAuditEventCommand
import com.diid.stayflow.audit.application.port.outbound.AuditAccess
import com.diid.stayflow.audit.application.port.outbound.AuditActorNames
import com.diid.stayflow.audit.application.query.AuditListQuery
import com.diid.stayflow.audit.application.result.AuditFailure
import com.diid.stayflow.audit.application.service.ReadAuditService
import com.diid.stayflow.audit.application.service.RecordAuditEventService
import com.diid.stayflow.authentication.LoginIdentityFixture
import com.fasterxml.jackson.databind.ObjectMapper
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.dao.DataAccessException
import org.springframework.dao.DataIntegrityViolationException
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate
import org.springframework.jdbc.datasource.DataSourceTransactionManager
import org.springframework.jdbc.datasource.DriverManagerDataSource
import org.springframework.transaction.IllegalTransactionStateException
import org.springframework.transaction.support.TransactionTemplate
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

/** Real PostgreSQL constraints and transaction propagation, in a disposable schema per scenario. */
@Tag("integration")
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
class AuditPostgresIntegrationTest {
    @Test fun `writer requires caller transaction and audit rolls back with business mutation`() =
        database { f ->
            assertThrows(IllegalTransactionStateException::class.java) { f.writer.execute(event()) }
            assertEquals(0, f.count())
            assertThrows(IllegalStateException::class.java) {
                f.tx.executeWithoutResult {
                    f.jdbc.update("update accommodations set name='Changed' where id='hotel-a'")
                    f.writer.execute(event())
                    error("later business failure")
                }
            }
            assertEquals(0, f.count())
            assertEquals("Hotel A", f.jdbc.queryForObject("select name from accommodations where id='hotel-a'", String::class.java))
            f.tx.executeWithoutResult { f.writer.execute(event()) }
            assertEquals(1, f.count())
        }

    @Test fun `audit storage failure rolls back caller writes and linked events`() =
        database { f ->
            f.jdbc.execute("alter table hotel_audit_event_links add constraint test_reject_room check (entity_type <> 'room')")
            assertThrows(DataIntegrityViolationException::class.java) {
                f.tx.executeWithoutResult {
                    f.jdbc.update("update accommodations set name='Changed' where id='hotel-a'")
                    f.writer.execute(event().copy(links = listOf(AuditLinkCommand("room", "room-a"))))
                }
            }
            assertEquals(0, f.count())
            assertEquals(0, f.jdbc.queryForObject("select count(*) from hotel_audit_event_links", Int::class.java))
            assertEquals("Hotel A", f.jdbc.queryForObject("select name from accommodations where id='hotel-a'", String::class.java))
        }

    @Test fun `replay creates one event with distinct links while another hotel can reuse key`() =
        database { f ->
            val command = event().copy(links = listOf(AuditLinkCommand("booking", "booking-a"), AuditLinkCommand("booking", "booking-a")))
            repeat(2) { f.tx.executeWithoutResult { f.writer.execute(command) } }
            f.tx.executeWithoutResult { f.writer.execute(command.copy(accommodationId = "hotel-b")) }
            assertEquals(2, f.count())
            assertEquals(
                2,
                f.jdbc.queryForObject("select count(*) from hotel_audit_event_links where accommodation_id='hotel-a'", Int::class.java),
            )
        }

    @Test fun `dedup collision never silently drops another business intent`() =
        database { f ->
            f.tx.executeWithoutResult { f.writer.execute(event()) }
            assertThrows(IllegalStateException::class.java) {
                f.tx.executeWithoutResult {
                    f.jdbc.update("update accommodations set name='Changed' where id='hotel-a'")
                    f.writer.execute(event().copy(details = mapOf("amount" to 40000)))
                }
            }
            assertEquals(1, f.count())
            assertEquals("Hotel A", f.jdbc.queryForObject("select name from accommodations where id='hotel-a'", String::class.java))
            // A legitimate retry may have another observation clock and display name, but the business intent is the same.
            f.tx.executeWithoutResult { f.writer.execute(event().copy(occurredAt = NOW.plusSeconds(1))) }
            assertEquals(1, f.count())
        }

    @Test fun `invalid payload and excessive query bounds reject before storage`() =
        database { f ->
            assertThrows(IllegalArgumentException::class.java) {
                f.tx.executeWithoutResult { f.writer.execute(event().copy(details = mapOf("text" to "x".repeat(1_000_001)))) }
            }
            assertThrows(IllegalArgumentException::class.java) {
                f.tx.executeWithoutResult { f.writer.execute(event().copy(targetId = " ")) }
            }
            assertThrows(AuditFailure::class.java) {
                f.reader.list(AuditListQuery("hotel-a", NOW, NOW.plusSeconds(366L * 86400 + 1)))
            }
            assertEquals(0, f.count())
        }

    @Test fun `same instant cursor pages are stable and tenant linked filtering never multiplies rows`() =
        database { f ->
            repeat(5) { index ->
                f.tx.executeWithoutResult {
                    f.writer.execute(
                        event(
                            "key-$index",
                        ).copy(
                            targetId = "order-$index",
                            links = listOf(AuditLinkCommand("room", "110"), AuditLinkCommand("booking", "booking-internal", "BK-01")),
                        ),
                    )
                }
            }
            f.tx.executeWithoutResult { f.writer.execute(event().copy(accommodationId = "hotel-b")) }
            val query = AuditListQuery("hotel-a", NOW.minusSeconds(1), NOW.plusSeconds(1), size = 2)
            val first = f.reader.list(query)
            assertEquals(2, first.items.size)
            val second = f.reader.list(query.copy(beforeTime = first.nextBeforeTime, beforeId = first.nextBeforeId))
            val third = f.reader.list(query.copy(beforeTime = second.nextBeforeTime, beforeId = second.nextBeforeId))
            val ids = (first.items + second.items + third.items).map { it.id }
            assertEquals(5, ids.size)
            assertEquals(5, ids.toSet().size)
            assertEquals(null, third.nextBeforeId)
            assertEquals(
                5,
                f.reader
                    .list(query.copy(size = 100, entityType = "room", entityId = "110"))
                    .items.size,
            )
            assertEquals(
                0,
                f.reader
                    .list(query.copy(entityType = "room", entityId = "foreign"))
                    .items.size,
            )
            assertEquals(
                0,
                f.reader
                    .list(query.copy(actions = listOf("billing.payment.refunded")))
                    .items.size,
            )
            assertEquals(
                0,
                f.reader
                    .list(query.copy(actorId = "other-owner"))
                    .items.size,
            )
            assertEquals(
                5,
                f.reader
                    .list(query.copy(size = 100, search = "BK-01"))
                    .items.size,
            )
            assertEquals(
                0,
                f.reader
                    .list(query.copy(search = "%"))
                    .items.size,
            )
            val foreignId =
                f.reader
                    .list(query.copy(accommodationId = "hotel-b"))
                    .items
                    .single()
                    .id
            assertThrows(AuditFailure::class.java) { f.reader.detail("hotel-a", foreignId) }
            assertEquals(first.items.first().id, f.reader.detail("hotel-a", first.items.first().id).id)
        }

    @Test fun `search folds Vietnamese business snapshots and excludes technical values`() =
        database { f ->
            f.tx.executeWithoutResult {
                f.writer.execute(
                    event("search-business").copy(
                        targetId = "hidden-target-reference",
                        details = mapOf("title" to "Giao nước lúa mạch", "internalNote" to "hidden-payload"),
                        changes =
                            mapOf(
                                "name" to mapOf("before" to "Dịch vụ cũ", "after" to "Dịch vụ mới"),
                                "items" to
                                    mapOf(
                                        "after" to
                                            listOf(
                                                mapOf(
                                                    "itemName" to "Khăn tắm",
                                                    "itemCode" to "KT-01",
                                                    "itemId" to "hidden-item-reference",
                                                ),
                                            ),
                                    ),
                            ),
                        links = listOf(AuditLinkCommand("booking", "hidden-booking-reference", "BK-2026")),
                    ),
                )
            }
            val query = AuditListQuery("hotel-a", NOW.minusSeconds(1), NOW.plusSeconds(1))
            for (term in listOf("  GIAO   NUOC  ", "lúa mạch", "dich vu cu", "BK-2026", "khan tam", "KT-01")) {
                assertEquals(
                    1,
                    f.reader
                        .list(query.copy(search = term))
                        .items.size,
                    term,
                )
            }
            for (term in listOf(
                "hidden-target-reference",
                "hidden-booking-reference",
                "hidden-payload",
                "hidden-item-reference",
                "service.cash_received",
                "%",
            )) {
                assertEquals(
                    0,
                    f.reader
                        .list(query.copy(search = term))
                        .items.size,
                    term,
                )
            }
            val titleSearch = query.copy(search = "nhan tien", searchActions = listOf("service.cash_received"))
            assertEquals(
                1,
                f.reader
                    .list(titleSearch)
                    .items.size,
            )
            assertEquals(
                0,
                f.reader
                    .list(titleSearch.copy(actions = listOf("task.created")))
                    .items.size,
            )
            assertEquals(
                0,
                f.reader
                    .list(titleSearch.copy(accommodationId = "hotel-b"))
                    .items.size,
            )
        }

    @Test fun `catalog uses latest recorded room label and never leaks another hotel options`() =
        database { f ->
            f.tx.executeWithoutResult {
                f.writer.execute(event("room-old").copy(links = listOf(AuditLinkCommand("room", "room-a", "101"))))
                f.writer.execute(
                    event("room-new").copy(occurredAt = NOW.plusSeconds(1), links = listOf(AuditLinkCommand("room", "room-a", "102"))),
                )
                f.writer.execute(
                    event(
                        "foreign-room",
                    ).copy(
                        accommodationId = "hotel-b",
                        actorId = "foreign-owner",
                        links = listOf(AuditLinkCommand("room", "room-b", "Private room")),
                    ),
                )
            }
            val catalog = f.reader.catalog("hotel-a")
            assertEquals(listOf("room-a"), catalog.rooms.map { it.entityId })
            assertEquals("102", catalog.rooms.single().entityLabel)
            assertEquals(listOf("owner-a"), catalog.actors.map { it.actorId })
            assertFalse(catalog.actorsTruncated || catalog.roomsTruncated)
        }

    @Test fun `access is checked for detail list and catalog before reading`() =
        database { f ->
            f.tx.executeWithoutResult { f.writer.execute(event()) }
            val denied = ReadAuditService(AuditAccess { throw AuditFailure("AUDIT_FORBIDDEN", 403) }, f.work, f.repo)
            assertThrows(AuditFailure::class.java) { denied.list(AuditListQuery("hotel-a", NOW.minusSeconds(1), NOW.plusSeconds(1))) }
            assertThrows(AuditFailure::class.java) { denied.detail("hotel-a", "missing") }
            assertThrows(AuditFailure::class.java) { denied.catalog("hotel-a") }
            assertTrue(
                f.reader
                    .catalog("hotel-a")
                    .actions
                    .contains("service.cash_received"),
            )
            assertFalse(
                f.reader
                    .catalog("hotel-b")
                    .actions
                    .contains("service.cash_received"),
            )
        }

    @Test fun `events and links are immutable and cannot cross tenant foreign key`() =
        database { f ->
            f.tx.executeWithoutResult { f.writer.execute(event()) }
            val id = f.jdbc.queryForObject("select id from hotel_audit_events", String::class.java)!!
            assertThrows(DataAccessException::class.java) { f.jdbc.update("update hotel_audit_events set reason='rewrite' where id=?", id) }
            assertThrows(DataAccessException::class.java) { f.jdbc.update("delete from hotel_audit_events where id=?", id) }
            assertThrows(DataAccessException::class.java) {
                f.jdbc.update("update hotel_audit_event_links set entity_id='rewrite' where event_id=?", id)
            }
            assertThrows(DataAccessException::class.java) { f.jdbc.update("delete from hotel_audit_event_links where event_id=?", id) }
            assertThrows(DataIntegrityViolationException::class.java) {
                f.jdbc.update(
                    "insert into hotel_audit_event_links(accommodation_id,event_id,entity_type,entity_id) " +
                        "values ('hotel-b',?,'room','foreign')",
                    id,
                )
            }
            assertEquals(1, f.count())
        }

    private fun event(key: String = "receipt-one") =
        RecordAuditEventCommand(
            "hotel-a",
            "service.cash_received",
            "OWNER",
            "owner-a",
            "service_order",
            "order-a",
            NOW,
            changes = mapOf("cashReceived" to mapOf("before" to false, "after" to true)),
            details = mapOf("amount" to 30000),
            deduplicationKey = key,
        )

    private class Fixture(
        source: DriverManagerDataSource,
    ) {
        val jdbc = JdbcTemplate(source)
        val manager = DataSourceTransactionManager(source)
        val tx = TransactionTemplate(manager)
        val work = SpringAuditUnitOfWork(manager)
        val repo = JdbcAuditEventRepository(NamedParameterJdbcTemplate(source), ObjectMapper())
        val writer = RecordAuditEventService(work, repo, Clock.fixed(NOW, ZoneOffset.UTC), AuditActorNames { _, _, _ -> "Synthetic owner" })
        val reader = ReadAuditService(AuditAccess { }, work, repo)

        fun count() = jdbc.queryForObject("select count(*) from hotel_audit_events", Int::class.java)
    }

    private fun database(test: (Fixture) -> Unit) {
        val schema = "audit_" + UUID.randomUUID().toString().replace("-", "")
        val url = System.getenv("AUTH_TEST_DATABASE_URL")
        val source =
            DriverManagerDataSource(
                url + (if (url.contains('?')) "&" else "?") + "currentSchema=$schema",
                System.getenv("AUTH_TEST_DATABASE_USERNAME"),
                System.getenv("AUTH_TEST_DATABASE_PASSWORD"),
            )
        val f = Fixture(source)
        try {
            Flyway
                .configure()
                .dataSource(source)
                .schemas(schema)
                .defaultSchema(schema)
                .locations("classpath:db/migration")
                .load()
                .migrate()
            f.jdbc.update(
                "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at,updated_at) " +
                    "values ('owner-a',?,?,'Owner',true,now(),now())",
                "audit@example.test",
                LoginIdentityFixture.forEmail(f.jdbc, "audit@example.test", "unused"),
            )
            for ((id, name) in listOf("hotel-a" to "Hotel A", "hotel-b" to "Hotel B")) {
                f.jdbc.update(
                    "insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) " +
                        "values (?,'owner-a',?,?,'test','active','StayFlow',now(),now())",
                    id,
                    name,
                    id,
                )
            }
            test(f)
        } finally {
            f.jdbc.execute("drop schema if exists $schema cascade")
        }
    }

    private companion object {
        val NOW: Instant = Instant.parse("2026-10-18T03:00:00Z")
    }
}
