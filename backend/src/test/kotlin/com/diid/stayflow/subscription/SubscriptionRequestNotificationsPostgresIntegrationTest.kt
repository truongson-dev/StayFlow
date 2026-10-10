package com.diid.stayflow.subscription

import com.diid.stayflow.agency.application.port.inbound.ReadAgencyContactsUseCase
import com.diid.stayflow.authentication.application.port.inbound.ListActiveAdminContactsUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadActorContextUseCase
import com.diid.stayflow.authentication.application.result.AdminContactResult
import com.diid.stayflow.notification.adapter.inbound.web.mapper.NotificationWebMapper
import com.diid.stayflow.notification.adapter.outbound.persistence.JdbcAdminNotificationRepository
import com.diid.stayflow.notification.adapter.outbound.realtime.AfterCommitNotificationUpdates
import com.diid.stayflow.notification.adapter.outbound.transaction.SpringNotificationUnitOfWork
import com.diid.stayflow.notification.application.command.NotificationActorInput
import com.diid.stayflow.notification.application.port.outbound.NotificationAccessContext
import com.diid.stayflow.notification.application.port.outbound.NotificationSubscription
import com.diid.stayflow.notification.application.query.ListAdminNotificationsQuery
import com.diid.stayflow.notification.application.service.EnqueueAdminNotificationService
import com.diid.stayflow.notification.application.service.ListAdminNotificationsService
import com.diid.stayflow.notification.application.service.NotificationAccess
import com.diid.stayflow.notification.application.service.NotificationBoundary
import com.diid.stayflow.notification.domain.model.NotificationRecipient
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.subscription.adapter.outbound.crosscontext.DirectorySubscriptionReminderAdapter
import com.diid.stayflow.subscription.adapter.outbound.crosscontext.NotificationSubscriptionRequestAdapter
import com.diid.stayflow.subscription.adapter.outbound.persistence.JdbcSubscriptionRepository
import com.diid.stayflow.subscription.adapter.outbound.transaction.SpringSubscriptionUnitOfWork
import com.diid.stayflow.subscription.application.command.ReviewSubscriptionRequestCommand
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionActor
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionReminderAudience
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionReminderContact
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionReminderDirectory
import com.diid.stayflow.subscription.application.service.SubscriptionComposer
import com.diid.stayflow.subscription.application.service.SubscriptionRequestAnnouncer
import com.diid.stayflow.subscription.application.service.SubscriptionRequestsService
import com.diid.stayflow.subscription.domain.exception.SubscriptionFailure
import com.diid.stayflow.subscription.domain.model.SubscriptionOperation
import com.diid.stayflow.subscription.domain.model.SubscriptionRequest
import com.diid.stayflow.subscription.domain.model.SubscriptionRequestStatus
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.mockito.Mockito.mock
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.datasource.DataSourceTransactionManager
import org.springframework.jdbc.datasource.DriverManagerDataSource
import java.time.Clock
import java.time.ZoneOffset
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

@Tag("integration")
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
class SubscriptionRequestNotificationsPostgresIntegrationTest {
    private val schema = "request_notifications_" + UUID.randomUUID().toString().replace("-", "")
    private val clock = Clock.fixed(PurchaseFixture.now, ZoneOffset.UTC)
    private val changed = CopyOnWriteArrayList<NotificationRecipient>()
    private val published = CountDownLatch(2)
    private val updates =
        AfterCommitNotificationUpdates { _, recipient ->
            changed += recipient
            published.countDown()
        }
    private var firstEmail = "one@example.test"
    private lateinit var repository: JdbcSubscriptionRepository
    private lateinit var jdbc: JdbcTemplate
    private lateinit var work: SpringSubscriptionUnitOfWork
    private lateinit var notificationWork: SpringNotificationUnitOfWork
    private lateinit var inbox: JdbcAdminNotificationRepository
    private lateinit var service: SubscriptionRequestsService

    @BeforeEach fun setup() {
        val url = System.getenv("AUTH_TEST_DATABASE_URL")
        val source =
            DriverManagerDataSource(
                url + (if (url.contains('?')) "&" else "?") + "currentSchema=$schema",
                System.getenv("AUTH_TEST_DATABASE_USERNAME"),
                System.getenv("AUTH_TEST_DATABASE_PASSWORD"),
            )
        jdbc = JdbcTemplate(source)
        Flyway
            .configure()
            .dataSource(source)
            .schemas(schema)
            .defaultSchema(schema)
            .load()
            .migrate()
        jdbc.update(
            "insert into admins(id,name,email,password_hash,role,created_at,updated_at) values " +
                "('admin1','One','one@example.test','hash','test-only',now(),now())," +
                "('admin2','Two','two@example.test','hash','test-only',now(),now())",
        )
        val owner =
            requireNotNull(
                jdbc.queryForObject("select owner_id from accommodations where id=?", String::class.java, "stayflow-demo-hotel"),
            )
        jdbc.update(
            "insert into agency_organizations(id,name,email,is_active,created_at,updated_at) " +
                "values('agency','North Agency','agency@example.test',true,now(),now())",
        )
        jdbc.update(
            "insert into accommodations(id,owner_id,agency_id,name,code,type,status,created_at,updated_at) " +
                "values('hotel',?,'agency','Hotel One','H1','hotel','active',now(),now())",
            owner,
        )
        val manager = DataSourceTransactionManager(source)
        work = SpringSubscriptionUnitOfWork(manager)
        notificationWork = SpringNotificationUnitOfWork(manager)
        inbox = JdbcAdminNotificationRepository(jdbc)
        repository = JdbcSubscriptionRepository(jdbc)
        val notices =
            NotificationSubscriptionRequestAdapter(
                { error("Forwarding must not notify the Agency") },
                EnqueueAdminNotificationService(inbox, notificationWork, clock, NotificationBoundary(), updates),
            )
        val adminDirectory =
            DirectorySubscriptionReminderAdapter(
                mock(ReadAccommodationContextUseCase::class.java),
                mock(ReadActorContextUseCase::class.java),
                mock(ReadAgencyContactsUseCase::class.java),
                object : ListActiveAdminContactsUseCase {
                    override fun execute() =
                        listOf(
                            AdminContactResult("admin1", "One", firstEmail),
                            AdminContactResult("admin2", "Two", "two@example.test"),
                        )
                },
            )
        val directory =
            object : SubscriptionReminderDirectory by adminDirectory {
                override fun agencies(agencyIds: Set<String>) =
                    listOf(
                        SubscriptionReminderContact("agency", "North Agency", "agency@example.test", SubscriptionReminderAudience.AGENCY),
                    )

                override fun names(accommodationIds: Set<String>) = listOf("Hotel One")
            }
        val access = PurchaseFixture.Access(SubscriptionActor("AGENCY", "member"))
        service =
            SubscriptionRequestsService(
                work,
                access,
                repository,
                SubscriptionComposer(access, repository, PurchaseFixture.Owned()),
                SubscriptionRequestAnnouncer(repository, directory, { _, _ -> }, notices),
                clock,
            )
        work.execute {
            repository.saveRequest(
                SubscriptionRequest(
                    "request",
                    owner,
                    "agency",
                    setOf("hotel"),
                    null,
                    null,
                    SubscriptionOperation.RENEW,
                    "PRO",
                    emptySet(),
                    3,
                    100000,
                    SubscriptionRequestStatus.PENDING_AGENCY,
                    "pending",
                    owner,
                    clock.instant(),
                    clock.instant(),
                ),
                null,
            )
        }
    }

    @AfterEach fun cleanup() {
        updates.close()
        if (::jdbc.isInitialized) jdbc.execute("drop schema if exists $schema cascade")
    }

    private fun forward(revision: String = "pending") = service.forward(ReviewSubscriptionRequestCommand("request", revision, "paid"))

    @Test fun `committed forwarding reaches each Admin once and preserves separate read state`() {
        assertEquals("FORWARDED_TO_ADMIN", forward().status)
        assertTrue(published.await(2, TimeUnit.SECONDS))
        assertEquals(setOf("admin1", "admin2"), changed.map { it.id }.toSet())
        val access = NotificationAccess(mock(NotificationAccessContext::class.java), clock, mock(NotificationSubscription::class.java))
        val list = ListAdminNotificationsService(inbox, access, notificationWork, NotificationBoundary())
        val page =
            NotificationWebMapper().adminPage(
                list.execute(ListAdminNotificationsQuery(NotificationActorInput("ADMIN", "admin1", null))),
            )
        val item = page.items.single()
        assertEquals("SUBSCRIPTION_REQUEST_FORWARDED", item.kind)
        assertEquals("request", item.subscriptionRequestId)
        assertEquals("North Agency", item.params?.get("agencyName"))
        assertNull(item.ticketId)
        assertNull(item.accommodationId)
        assertFalse(inbox.markRead("unknown-admin", item.id, clock.instant()))
        assertTrue(inbox.markRead("admin1", item.id, clock.instant()))
        assertEquals(0L, inbox.unreadCount("admin1"))
        assertEquals(1L, inbox.unreadCount("admin2"))
        assertThrows(SubscriptionFailure::class.java) { forward() }
        assertThrows(SubscriptionFailure::class.java) { forward(requireNotNull(repository.request("request")).revision) }
        assertEquals(2, jdbc.queryForObject("select count(*) from admin_notifications", Int::class.java))
    }

    @Test fun `an active Admin without email still receives the Console notice`() {
        firstEmail = ""
        forward()
        assertEquals(1L, inbox.unreadCount("admin1"))
        assertEquals(1L, inbox.unreadCount("admin2"))
    }

    @Test fun `rolling back forwarding discards request state inbox and realtime updates`() {
        assertThrows(IllegalStateException::class.java) {
            work.execute {
                forward()
                assertEquals(2, jdbc.queryForObject("select count(*) from admin_notifications", Int::class.java))
                assertTrue(changed.isEmpty())
                error("Rollback the request transaction")
            }
        }
        assertEquals("PENDING_AGENCY", repository.request("request")?.status?.name)
        assertEquals(0L, inbox.unreadCount("admin1"))
        assertEquals(0L, inbox.unreadCount("admin2"))
        assertTrue(changed.isEmpty())
    }
}
