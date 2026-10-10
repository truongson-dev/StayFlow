package com.diid.stayflow.guest

import com.diid.stayflow.authentication.LoginIdentityFixture
import com.diid.stayflow.booking.adapter.outbound.persistence.JdbcGuestBookingReferenceReader
import com.diid.stayflow.booking.application.port.inbound.ReadGuestBookingReferencesUseCase
import com.diid.stayflow.booking.application.result.GuestBookingReferenceResult
import com.diid.stayflow.guest.adapter.outbound.crosscontext.BookingGuestReferencesAdapter
import com.diid.stayflow.guest.adapter.outbound.persistence.JdbcCheckinGroupRepository
import com.diid.stayflow.guest.adapter.outbound.persistence.JdbcGuestIdentityRepository
import com.diid.stayflow.guest.adapter.outbound.persistence.JdbcGuestRepository
import com.diid.stayflow.guest.adapter.outbound.security.AesGcmPersonalDataProtection
import com.diid.stayflow.guest.adapter.outbound.security.GuestDataProtectionKeys
import com.diid.stayflow.guest.adapter.outbound.security.SecureCheckinGroupSecrets
import com.diid.stayflow.guest.adapter.outbound.transaction.SpringGuestUnitOfWork
import com.diid.stayflow.guest.application.command.CreateCheckinGroupCommand
import com.diid.stayflow.guest.application.command.PersonInput
import com.diid.stayflow.guest.application.port.outbound.CheckinGroupSecrets
import com.diid.stayflow.guest.application.port.outbound.GuestAccommodation
import com.diid.stayflow.guest.application.port.outbound.GuestAccommodations
import com.diid.stayflow.guest.application.port.outbound.GuestAuthorization
import com.diid.stayflow.guest.application.port.outbound.GuestCurrentActor
import com.diid.stayflow.guest.application.port.outbound.GuestRetention
import com.diid.stayflow.guest.application.port.outbound.GuestRetentionPolicies
import com.diid.stayflow.guest.application.service.CreateCheckinGroupService
import com.diid.stayflow.guest.application.service.GuestAccess
import com.diid.stayflow.guest.application.service.GuestBoundary
import com.diid.stayflow.guest.application.service.GuestPeople
import com.diid.stayflow.guest.application.service.IdentityRetention
import com.diid.stayflow.guest.domain.exception.GuestFailure
import com.diid.stayflow.guest.domain.model.AgeGroup
import com.diid.stayflow.guest.domain.model.GuestIdentity
import com.diid.stayflow.guest.domain.model.IdentityRole
import com.diid.stayflow.guest.domain.model.PersonalData
import com.diid.stayflow.guest.domain.model.PurgeCandidate
import com.diid.stayflow.guest.domain.port.outbound.CheckinGroupRepository
import com.diid.stayflow.guest.domain.service.CheckinGroupRules
import com.diid.stayflow.guest.domain.service.IdentityMerge
import com.diid.stayflow.guest.domain.service.PersonRules
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.mockito.Mockito.mock
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.datasource.DataSourceTransactionManager
import org.springframework.jdbc.datasource.DriverManagerDataSource
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@org.junit.jupiter.api.Tag("integration")
class GuestPersistenceConcurrencyPostgresTest {
    private val now = Instant.parse("2026-09-28T10:00:00Z")
    private val day = 86_400L
    private val protection =
        AesGcmPersonalDataProtection(GuestDataProtectionKeys.parse("test-1", GuestFixtures.key(4), "", GuestFixtures.key(5)))

    private fun database(test: (JdbcTemplate, SpringGuestUnitOfWork, String) -> Unit) {
        val schema = "guest_concurrency_" + UUID.randomUUID().toString().replace("-", "")
        val url = System.getenv("AUTH_TEST_DATABASE_URL")
        val source =
            DriverManagerDataSource(
                url + (if (url.contains('?')) "&" else "?") + "currentSchema=$schema&ApplicationName=$schema",
                System.getenv("AUTH_TEST_DATABASE_USERNAME"),
                System.getenv("AUTH_TEST_DATABASE_PASSWORD"),
            )
        val jdbc = JdbcTemplate(source)
        try {
            Flyway
                .configure()
                .dataSource(source)
                .schemas(schema)
                .defaultSchema(schema)
                .load()
                .migrate()
            jdbc.update(
                "insert into accommodation_owner(id,email,login_identity_id,name,created_at,updated_at) " +
                    "values ('owner',?,?,'Owner',now(),now())",
                "concurrency@example.test",
                LoginIdentityFixture.forEmail(jdbc, "concurrency@example.test", "unused"),
            )
            jdbc.execute(
                """
                insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at)
                    values ('hotel','owner','Hotel','CONCURRENT','hotel','active','EXTERNAL',now(),now());
                """.trimIndent(),
            )
            test(jdbc, SpringGuestUnitOfWork(DataSourceTransactionManager(source)), schema)
        } finally {
            jdbc.execute("drop schema if exists $schema cascade")
        }
    }

    private fun retention(jdbc: JdbcTemplate) =
        IdentityRetention(
            JdbcGuestIdentityRepository(jdbc),
            BookingGuestReferencesAdapter(
                ReadGuestBookingReferencesUseCase { accommodationId, bookers, bookings ->
                    JdbcGuestBookingReferenceReader(jdbc).find(accommodationId, bookers, bookings).map {
                        GuestBookingReferenceResult(it.bookingId, it.bookerGuestId, it.open, it.checkOutAt, it.closedAt)
                    }
                },
            ),
            GuestRetentionPolicies { GuestRetention(24, 30) },
        )

    private fun worker(
        jdbc: JdbcTemplate,
        work: SpringGuestUnitOfWork,
        at: Instant = now,
    ) = com.diid.stayflow.guest.application.service.PurgeGuestIdentitiesService(
        work,
        JdbcCheckinGroupRepository(jdbc),
        JdbcGuestIdentityRepository(jdbc),
        retention(jdbc),
        CheckinGroupRules(),
        Clock.fixed(at, ZoneOffset.UTC),
        com.diid.stayflow.guest.application.service.GuestAuditTrail(
            com.diid.stayflow.guest.application.port.outbound
                .GuestAudit { },
            com.diid.stayflow.guest.application.port.outbound
                .GuestCurrentActor { error("Retention uses the system actor") },
        ),
    )

    private fun queuedRows(
        jdbc: JdbcTemplate,
        size: Int,
    ) {
        jdbc.update(
            "insert into guest_common(id, accommodation_id, identity_hash, purge_after, created_at, updated_at) " +
                "select 'row-' || lpad(i::text,4,'0'), 'hotel', repeat('a',64), ?, ?, ? from generate_series(1,?) i",
            java.sql.Timestamp.from(now),
            java.sql.Timestamp.from(now),
            java.sql.Timestamp.from(now),
            size,
        )
        jdbc.update(
            "insert into guest_sensitive(common_id,key_id,nonce,ciphertext) " +
                "select id,'test','test-nonce','test-ciphertext' from guest_common",
        )
    }

    @Test fun `one poll drains more than two batches with independent commits and ignores future rows`() =
        database { jdbc, work, _ ->
            queuedRows(jdbc, 251)
            jdbc.update(
                "insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) " +
                    "values ('other-hotel','owner','Other hotel','OTHER','hotel','active','EXTERNAL',now(),now())",
            )
            jdbc.update("update guest_common set accommodation_id='other-hotel' where id > 'row-0125'")
            jdbc.update("update guest_common set purge_after = ? where id='row-0251'", java.sql.Timestamp.from(now.plusSeconds(60)))
            val service = worker(jdbc, work)
            org.junit.jupiter.api.Assertions.assertThrows(IllegalStateException::class.java) {
                work.execute {
                    assertEquals(250, service.execute())
                    error("Roll back ambient transaction after independently committed batches")
                }
            }
            assertEquals(250, jdbc.queryForObject("select count(*) from guest_common where purged_at is not null", Int::class.java))
            assertEquals(1, jdbc.queryForObject("select count(*) from guest_sensitive", Int::class.java))
            assertEquals(0, service.execute())
        }

    @Test fun `failed second batch rolls back deletion and markers then retries only remaining work`() =
        database { jdbc, work, _ ->
            queuedRows(jdbc, 250)
            jdbc.execute(
                """
                create function reject_purge() returns trigger language plpgsql as 'begin
                  if NEW.id = ''row-0150'' and NEW.purged_at is not null then
                    raise exception ''Injected marker failure'';
                  end if;
                  return NEW;
                end';
                create trigger reject_purge before update on guest_common for each row execute function reject_purge();
                """.trimIndent(),
            )
            val service = worker(jdbc, work)
            org.junit.jupiter.api.Assertions
                .assertThrows(org.springframework.dao.DataAccessException::class.java) { service.execute() }
            assertEquals(100, jdbc.queryForObject("select count(*) from guest_common where purged_at is not null", Int::class.java))
            assertEquals(150, jdbc.queryForObject("select count(*) from guest_sensitive", Int::class.java))
            assertEquals(150L, service.overdue())
            jdbc.execute("drop trigger reject_purge on guest_common")
            assertEquals(150, service.execute())
            assertEquals(0L, service.overdue())
            assertEquals(0, service.execute())
        }

    @Test fun `queue is tenant scoped, row only, and cannot postpone or resurrect purged rows`() =
        database { jdbc, work, _ ->
            queuedRows(jdbc, 1)
            work.execute { GuestFixtures.insert(jdbc, "profile", "hotel", "G26-0001", "Profile", "+84912345678") }
            jdbc.update("update guest_common set guest_id='profile', purge_after=null where id='row-0001'")
            val identities = JdbcGuestIdentityRepository(jdbc)
            work.execute { identities.schedulePurge(PurgeCandidate("row-0001", "wrong-hotel"), now, now) }
            assertEquals(0, jdbc.queryForObject("select count(*) from guest_common where purge_after is not null", Int::class.java))
            work.execute { identities.schedulePurge(PurgeCandidate("row-0001", "hotel"), now, now) }
            work.execute { identities.schedulePurge(PurgeCandidate("row-0001", "hotel"), now.plusSeconds(60), now) }
            // The linked profile is the retention rule's decision, never a side effect of queueing its identity.
            assertEquals(1, jdbc.queryForObject("select count(*) from guest_common where purge_after is not null", Int::class.java))
            assertEquals(2, jdbc.queryForObject("select count(*) from guest_sensitive", Int::class.java))
            assertEquals(1L, worker(jdbc, work).overdue())
            assertEquals(1, worker(jdbc, work).execute())
            work.execute { identities.schedulePurge(PurgeCandidate("row-0001", "hotel"), now.plusSeconds(120), now) }
            assertEquals(0L, worker(jdbc, work).overdue())
            assertEquals(1, jdbc.queryForObject("select count(*) from guest_sensitive where common_id = 'profile'", Int::class.java))
            assertEquals(1, jdbc.queryForObject("select count(*) from guests where phone_hash is not null", Int::class.java))
        }

    private fun booking(
        jdbc: JdbcTemplate,
        id: String,
        booker: String,
        status: String,
        checkOut: Instant,
        closedAt: Instant? = null,
    ) {
        jdbc.update(
            "insert into bookings(id,accommodation_id,code,booker_guest_id,source,status,check_in_at,check_out_at," +
                "checked_out_at,cancelled_at,created_by_actor_type,created_by_actor_id,created_at,updated_at) " +
                "values (?,'hotel',?,?,'DIRECT',?,?,?,?,?,'OWNER','owner',?,?)",
            id,
            id.uppercase(),
            booker,
            status,
            java.sql.Timestamp.from(checkOut.minusSeconds(day)),
            java.sql.Timestamp.from(checkOut),
            closedAt?.takeIf { status == "CHECKED_OUT" }?.let(java.sql.Timestamp::from),
            closedAt?.takeIf { status == "CANCELLED" }?.let(java.sql.Timestamp::from),
            java.sql.Timestamp.from(now),
            java.sql.Timestamp.from(now),
        )
    }

    private fun stayIdentity(
        jdbc: JdbcTemplate,
        id: String,
        bookingId: String,
        guestId: String,
    ) {
        jdbc.update(
            "insert into guest_common(id, accommodation_id, guest_id, booking_id, role, age_group, identity_hash, " +
                "created_at, updated_at) values (?, 'hotel', ?, ?, 'REPRESENTATIVE', 'ADULT', repeat('b',64), now(), now())",
            id,
            guestId,
            bookingId,
        )
        jdbc.update("insert into guest_sensitive(common_id,key_id,nonce,ciphertext) values (?,'test','test-nonce','test-ciphertext')", id)
    }

    private fun purgeAfter(
        jdbc: JdbcTemplate,
        id: String,
    ): Instant? = jdbc.queryForObject("select purge_after from guest_common where id = ?", java.sql.Timestamp::class.java, id)?.toInstant()

    private fun purged(
        jdbc: JdbcTemplate,
        id: String,
    ) = jdbc.queryForObject("select purged_at is not null from guest_common where id = ?", Boolean::class.java, id) == true

    @Test fun `checkout queues identities and profiles after the retention hours, never past an open booking`() =
        database { jdbc, work, _ ->
            work.execute {
                GuestFixtures.insert(jdbc, "booker", "hotel", "G26-0001", "Booker", "+84911111111")
                GuestFixtures.insert(jdbc, "stayer", "hotel", "G26-0002", "Stayer", "+84922222222")
                GuestFixtures.insert(jdbc, "solo", "hotel", "G26-0003", "Solo", "+84933333333")
            }
            val closed = now.minusSeconds(3_600)
            booking(jdbc, "closed", "booker", "CHECKED_OUT", now, closed)
            booking(jdbc, "future", "booker", "CONFIRMED", now.plusSeconds(10 * day))
            booking(jdbc, "solo-stay", "solo", "CHECKED_OUT", now, closed)
            stayIdentity(jdbc, "closed-booker", "closed", "booker")
            stayIdentity(jdbc, "closed-stayer", "closed", "stayer")
            stayIdentity(jdbc, "solo-identity", "solo-stay", "solo")
            val identities = JdbcGuestIdentityRepository(jdbc)
            work.execute {
                retention(jdbc).schedule("hotel", identities.findByBooking("hotel", "closed"), listOf("booker"), closed, now)
                retention(jdbc).schedule("hotel", identities.findByBooking("hotel", "solo-stay"), listOf("solo"), closed, now)
            }
            val window = closed.plusSeconds(24 * 3_600)
            // B31: the stay's identities and an unshared profile wait purgeAfterCheckoutHours after checkout.
            listOf("closed-booker", "closed-stayer", "stayer", "solo", "solo-identity").forEach {
                assertEquals(window, purgeAfter(jdbc, it), it)
            }
            // B32: the booker of another open booking is only re-checked after that booking's planned check-out.
            assertEquals(now.plusSeconds(11 * day), purgeAfter(jdbc, "booker"))
            assertEquals(0, worker(jdbc, work).execute())

            assertEquals(5, worker(jdbc, work, window).execute())
            assertTrue(listOf("closed-booker", "closed-stayer", "stayer", "solo", "solo-identity").all { purged(jdbc, it) })
            assertFalse(purged(jdbc, "booker"))
            assertEquals(1, jdbc.queryForObject("select count(*) from guest_sensitive where common_id = 'booker'", Int::class.java))
            assertEquals(1, jdbc.queryForObject("select count(*) from guests where phone_hash is not null", Int::class.java))
        }

    @Test fun `the purge job re-checks open and recently closed bookings before deleting a profile`() =
        database { jdbc, work, _ ->
            work.execute {
                GuestFixtures.insert(jdbc, "regular", "hotel", "G26-0001", "Regular", "+84911111111")
                GuestFixtures.insert(jdbc, "linked", "hotel", "G26-0002", "Linked", "+84922222222")
            }
            booking(jdbc, "first", "regular", "CHECKED_OUT", now.minusSeconds(day), now.minusSeconds(day))
            // Booked while the first stay's data waited for its purge: the profile must survive while it is open.
            booking(jdbc, "second", "regular", "CONFIRMED", now.plusSeconds(2 * day))
            // A profile only linked through a stay identity of the open booking is kept as well.
            stayIdentity(jdbc, "second-linked", "second", "linked")
            jdbc.update("update guest_common set purge_after = ? where id in ('regular', 'linked')", java.sql.Timestamp.from(now))
            assertEquals(0, worker(jdbc, work).execute())
            assertEquals(now.plusSeconds(3 * day), purgeAfter(jdbc, "regular"))
            assertEquals(now.plusSeconds(3 * day), purgeAfter(jdbc, "linked"))

            // Closed late: the profile is kept for the retention window after that closure, then purged.
            val cancelled = now.plusSeconds(2 * day + 12 * 3_600)
            jdbc.update(
                "update bookings set status = 'CANCELLED', cancelled_at = ? where id = 'second'",
                java.sql.Timestamp.from(cancelled),
            )
            assertEquals(0, worker(jdbc, work, now.plusSeconds(3 * day)).execute())
            assertEquals(cancelled.plusSeconds(24 * 3_600), purgeAfter(jdbc, "regular"))
            assertEquals(2, worker(jdbc, work, cancelled.plusSeconds(24 * 3_600)).execute())
            assertTrue(purged(jdbc, "regular") && purged(jdbc, "linked"))
            assertEquals(0, jdbc.queryForObject("select count(*) from guests where phone_hash is not null", Int::class.java))
        }

    @Test fun `another worker drains unlocked batches while claimed rows wait for their owner`() =
        database { jdbc, work, _ ->
            queuedRows(jdbc, 250)
            val identities = JdbcGuestIdentityRepository(jdbc)
            val claimed = CountDownLatch(1)
            val release = CountDownLatch(1)
            val pool = Executors.newSingleThreadExecutor()
            try {
                val first =
                    pool.submit {
                        work.executeNew {
                            val batch = identities.lockDue(now, 100)
                            assertEquals(100, batch.size)
                            claimed.countDown()
                            assertTrue(release.await(10, TimeUnit.SECONDS))
                            batch.forEach { identities.purgeScheduled(it, now) }
                        }
                    }
                assertTrue(claimed.await(5, TimeUnit.SECONDS))
                assertEquals(150, worker(jdbc, work).execute())
                release.countDown()
                first.get(5, TimeUnit.SECONDS)
                assertEquals(250, jdbc.queryForObject("select count(*) from guest_common where purged_at is not null", Int::class.java))
                assertEquals(0, worker(jdbc, work).execute())
            } finally {
                release.countDown()
                pool.shutdownNow()
                pool.awaitTermination(5, TimeUnit.SECONDS)
            }
        }

    @Test fun `concurrent declaration code collisions retry with no duplicate or orphan people`() =
        database { jdbc, work, _ ->
            val repository = JdbcCheckinGroupRepository(jdbc)
            val bothReady = CountDownLatch(2)
            val groups =
                object : CheckinGroupRepository by repository {
                    override fun lockCodes(accommodationId: String) {
                        bothReady.countDown()
                        assertTrue(bothReady.await(5, TimeUnit.SECONDS))
                        repository.lockCodes(accommodationId)
                    }
                }
            val generated = AtomicInteger()
            val attempted = ThreadLocal.withInitial { false }
            val random = SecureCheckinGroupSecrets()
            val secrets =
                object : CheckinGroupSecrets by random {
                    override fun newCode(): String {
                        if (!attempted.get()) {
                            attempted.set(true)
                            return "SAME01"
                        }
                        return "NEXT" + generated.incrementAndGet().toString().padStart(2, '0')
                    }
                }
            val service =
                CreateCheckinGroupService(
                    work,
                    GuestAccess(
                        mock(GuestCurrentActor::class.java),
                        mock(GuestAuthorization::class.java),
                        GuestAccommodations { GuestAccommodation(it, true, ZoneOffset.UTC, it, native = true) },
                        com.diid.stayflow.guest.application.port.outbound
                            .GuestSubscription { },
                    ),
                    groups,
                    JdbcGuestIdentityRepository(jdbc),
                    GuestRetentionPolicies { GuestRetention(0, 30) },
                    secrets,
                    GuestPeople(protection),
                    CheckinGroupRules(),
                    PersonRules(),
                    IdentityMerge(),
                    Clock.fixed(now, ZoneOffset.UTC),
                    com.diid.stayflow.guest.application.service.GuestAuditTrail(
                        com.diid.stayflow.guest.application.port.outbound
                            .GuestAudit { },
                        GuestCurrentActor { error("Public declaration actor is explicit") },
                    ),
                    GuestBoundary(),
                    com.diid.stayflow.guest.application.port.outbound
                        .GuestRoomTypes { emptyList() },
                )
            val command =
                CreateCheckinGroupCommand(
                    "hotel",
                    LocalDate.parse("2026-09-29"),
                    LocalDate.parse("2026-09-30"),
                    "leisure",
                    "standard",
                    "not_online",
                    PersonInput("Concurrent guest", "1990-01-01", "CCCD", "012345678901", address = "Test address", nationality = "VN"),
                )
            val pool = Executors.newFixedThreadPool(2)
            try {
                val pending =
                    (1..2).map {
                        pool.submit<com.diid.stayflow.guest.application.result.CreatedCheckinGroupResult> {
                            service.execute(
                                command,
                            )
                        }
                    }
                val created = pending.map { it.get(10, TimeUnit.SECONDS) }
                assertEquals(setOf("SAME01", "NEXT01"), created.map { it.code }.toSet())
                assertEquals(2, created.map { it.groupId }.toSet().size)
                assertEquals(2, jdbc.queryForObject("select count(*) from guest_checkin_groups", Int::class.java))
                assertEquals(2, jdbc.queryForObject("select count(*) from guest_common", Int::class.java))
                assertEquals(2, jdbc.queryForObject("select count(*) from guest_sensitive", Int::class.java))
                assertEquals(
                    2,
                    jdbc.queryForObject(
                        "select count(*) from guest_common c join guest_sensitive s on s.common_id=c.id " +
                            "join guest_checkin_groups g on g.id=c.checkin_group_id where g.status='SUBMITTED'",
                        Int::class.java,
                    ),
                )
            } finally {
                pool.shutdownNow()
            }
        }

    @Test fun `purge wins against blocked stale identity and profile writes without resurrecting sensitive data`() =
        database { jdbc, work, schema ->
            val identities = JdbcGuestIdentityRepository(jdbc)
            val profiles = JdbcGuestRepository(jdbc, protection)
            work.execute { GuestFixtures.insert(jdbc, "profile", "hotel", "G26-0001", "Concurrent profile", "+84912345678") }
            val staleProfile = requireNotNull(profiles.find("hotel", "profile"))
            val data =
                PersonalData("Concurrent identity", LocalDate.parse("1990-01-01"), "CCCD", "012345678901", null, null, "Test address", null)
            val staleIdentity =
                GuestIdentity(
                    "identity",
                    "hotel",
                    "profile",
                    null,
                    null,
                    IdentityRole.REPRESENTATIVE,
                    AgeGroup.ADULT,
                    null,
                    1990,
                    "VN",
                    protection.seal("hotel", "identity", data),
                    null,
                    null,
                    null,
                    now,
                    now,
                )
            work.execute { identities.insert(staleIdentity) }
            val purged = CountDownLatch(1)
            val commit = CountDownLatch(1)
            val pool = Executors.newFixedThreadPool(3)
            try {
                val purge =
                    pool.submit {
                        work.execute {
                            identities.purge(PurgeCandidate("identity", "hotel"), now)
                            purged.countDown()
                            assertTrue(commit.await(10, TimeUnit.SECONDS))
                        }
                    }
                assertTrue(purged.await(5, TimeUnit.SECONDS))
                val writeIdentity =
                    pool.submit<Throwable?> {
                        runCatching {
                            work.execute {
                                identities.update(
                                    staleIdentity,
                                )
                            }
                        }.exceptionOrNull()
                    }
                val writeProfile =
                    pool.submit<Throwable?> {
                        runCatching {
                            work.execute {
                                profiles.update(
                                    staleProfile,
                                )
                            }
                        }.exceptionOrNull()
                    }
                val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5)
                var waiting = 0
                while (waiting < 2 && System.nanoTime() < deadline) {
                    waiting =
                        jdbc.queryForObject(
                            "select count(*) from pg_stat_activity where application_name=? and wait_event_type='Lock'",
                            Int::class.java,
                            schema,
                        )
                            ?: 0
                    if (waiting < 2) Thread.sleep(10)
                }
                assertEquals(2, waiting, "Both stale writers must actually wait for the purge transaction")
                commit.countDown()
                purge.get(5, TimeUnit.SECONDS)
                for (failure in listOf(writeIdentity.get(5, TimeUnit.SECONDS), writeProfile.get(5, TimeUnit.SECONDS))) {
                    assertTrue(failure is GuestFailure)
                    assertEquals("GUEST_IDENTITY_PURGED", (failure as GuestFailure).code)
                }
                assertEquals(0, jdbc.queryForObject("select count(*) from guest_sensitive", Int::class.java))
                assertEquals(2, jdbc.queryForObject("select count(*) from guest_common where purged_at is not null", Int::class.java))
                assertEquals(
                    1,
                    jdbc.queryForObject("select count(*) from guests where phone_hash is null and email_hash is null", Int::class.java),
                )
            } finally {
                commit.countDown()
                pool.shutdownNow()
                pool.awaitTermination(5, TimeUnit.SECONDS)
            }
        }
}
