package com.diid.stayflow.notification

import com.diid.stayflow.authentication.LoginIdentityFixture
import com.diid.stayflow.notification.adapter.outbound.persistence.JdbcNotificationInboxRepository
import com.diid.stayflow.notification.adapter.outbound.persistence.JdbcPushRepository
import com.diid.stayflow.notification.adapter.outbound.persistence.JdbcTaskNotificationCleanup
import com.diid.stayflow.notification.adapter.outbound.push.SerialPushDispatcher
import com.diid.stayflow.notification.adapter.outbound.transaction.SpringNotificationUnitOfWork
import com.diid.stayflow.notification.application.command.DeleteTaskNotificationsCommand
import com.diid.stayflow.notification.application.command.EnqueueCheckoutRequestNotificationCommand
import com.diid.stayflow.notification.application.command.EnqueueGuestQrReadyNotificationCommand
import com.diid.stayflow.notification.application.command.EnqueueProcessNotificationCommand
import com.diid.stayflow.notification.application.command.EnqueueStaffNotificationCommand
import com.diid.stayflow.notification.application.port.outbound.AndroidPushTransport
import com.diid.stayflow.notification.application.port.outbound.NotificationUpdates
import com.diid.stayflow.notification.application.port.outbound.PushNotificationDeliveryPolicy
import com.diid.stayflow.notification.application.port.outbound.PushNotificationEligibility
import com.diid.stayflow.notification.application.port.outbound.PushSendOutcome
import com.diid.stayflow.notification.application.port.outbound.PushWakeup
import com.diid.stayflow.notification.application.port.outbound.RuntimeTelemetry
import com.diid.stayflow.notification.application.result.NotificationOperationException
import com.diid.stayflow.notification.application.result.NotificationOperationFailureKind
import com.diid.stayflow.notification.application.service.DeleteTaskNotificationsService
import com.diid.stayflow.notification.application.service.DispatchPushNotificationsService
import com.diid.stayflow.notification.application.service.EnqueueCheckoutRequestNotificationService
import com.diid.stayflow.notification.application.service.EnqueueGuestQrReadyNotificationService
import com.diid.stayflow.notification.application.service.EnqueueProcessNotificationService
import com.diid.stayflow.notification.application.service.EnqueueStaffNotificationService
import com.diid.stayflow.notification.application.service.NotificationBoundary
import com.diid.stayflow.notification.domain.model.NotificationAudience
import com.diid.stayflow.notification.domain.model.PushDevice
import com.diid.stayflow.notification.domain.port.outbound.PushRepositories
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.datasource.DataSourceTransactionManager
import org.springframework.jdbc.datasource.DriverManagerDataSource
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@org.junit.jupiter.api.Tag("integration")
class PushRuntimePostgresTest {
    private val clock = MutableClock()
    private lateinit var jdbc: JdbcTemplate
    private lateinit var repository: JdbcPushRepository
    private lateinit var ownerRepository: JdbcPushRepository
    private val repositories = PushRepositories { if (it == NotificationAudience.OWNER) ownerRepository else repository }
    private lateinit var work: SpringNotificationUnitOfWork
    private lateinit var notifications: EnqueueStaffNotificationService

    @BeforeEach fun setup() {
        val url = System.getenv("AUTH_TEST_DATABASE_URL")
        val scoped = url + (if (url.contains('?')) "&" else "?") + "currentSchema=runtime_push_test"
        val source =
            DriverManagerDataSource(scoped, System.getenv("AUTH_TEST_DATABASE_USERNAME"), System.getenv("AUTH_TEST_DATABASE_PASSWORD"))
        Flyway
            .configure()
            .dataSource(source)
            .schemas("runtime_push_test")
            .defaultSchema("runtime_push_test")
            .load()
            .migrate()
        jdbc = JdbcTemplate(source)
        work = SpringNotificationUnitOfWork(DataSourceTransactionManager(source))
        repository = JdbcPushRepository(jdbc)
        ownerRepository =
            JdbcPushRepository(jdbc, NotificationAudience.OWNER)
        jdbc.execute(
            "truncate owner_notification_push_deliveries,owner_notifications," +
                "owner_notification_push_devices,notification_push_deliveries,notifications," +
                "notification_push_devices,requests,accommodation_staffs,accommodations," +
                "accommodation_owner cascade",
        )
        jdbc.update(
            "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at," +
                "updated_at) values('owner',?,?,'Owner',true,now(),now())",
            "runtime@example.test",
            LoginIdentityFixture.forEmail(jdbc, "runtime@example.test", "x"),
        )
        jdbc.update(
            "insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) " +
                "values('hotel','owner','Hotel','RT','hotel','active','EXTERNAL',now(),now())",
        )
        jdbc.update(
            "insert into accommodation_staffs(id,accommodation_id,email,name,is_active,created_at," +
                "updated_at) values('staff','hotel','staff@example.test','Staff',true,now(),now())",
        )
        jdbc.update(
            "insert into requests(id,accommodation_id,category,content,status,origin,created_at," +
                "updated_at) values('request','hotel','supplies','Task','broadcasted','manual',now()," +
                "now())",
        )
        notifications = EnqueueStaffNotificationService(repository, work, PushWakeup {}, clock, NotificationBoundary())
    }

    private fun device(id: String) = PushDevice.register(id, "hotel", "staff", id, "fake-registration-token-" + id, clock.instant())

    private fun enqueue() =
        notifications.execute(
            EnqueueStaffNotificationCommand(
                "hotel",
                "request",
                "stable-event",
                "TASK_AVAILABLE",
                setOf("staff"),
                "Task",
                "Preview",
                clock.instant().plusSeconds(600),
            ),
        )

    @Test fun `notification enrollment rolls back with caller transaction and repeated event is idempotent`() {
        assertThrows(IllegalStateException::class.java) {
            work.execute {
                enqueue()
                error("business write failed")
            }
        }
        assertEquals(0, jdbc.queryForObject("select count(*) from notifications", Int::class.java))
        enqueue()
        enqueue()
        assertEquals(1, jdbc.queryForObject("select count(*) from notifications", Int::class.java))
    }

    @Test fun `invalid later recipient rolls back earlier intent and returns public application error`() {
        val failure =
            assertThrows(NotificationOperationException::class.java) {
                notifications.execute(
                    EnqueueStaffNotificationCommand(
                        "hotel",
                        "request",
                        "partial-event",
                        "TASK_AVAILABLE",
                        linkedSetOf("staff", ""),
                        "Task",
                        "Preview",
                        clock.instant().plusSeconds(600),
                    ),
                )
            }
        assertEquals(NotificationOperationFailureKind.INVALID_INPUT, failure.kind)
        assertEquals(0, jdbc.queryForObject("select count(*) from notifications", Int::class.java))
    }

    @Test fun `durable restart retries only failed devices and preserves stable event id`() {
        work.execute {
            repository.register(device("a"))
            repository.register(device("b"))
        }
        enqueue()
        val sent = mutableListOf<String>()
        var failB = true
        val transport =
            AndroidPushTransport { intent, device ->
                assertEquals("stable-event", intent.eventId)
                sent += device.deviceId
                if (device.deviceId ==
                    "b" &&
                    failB
                ) {
                    PushSendOutcome(false, errorCode = "UNAVAILABLE")
                } else {
                    PushSendOutcome(true, "provider-" + device.id)
                }
            }

        fun dispatcher() =
            DispatchPushNotificationsService(repositories, work, PushNotificationEligibility { _, _, _, _ -> true }, transport, clock)
        dispatcher().execute()
        assertEquals(setOf("a", "b"), sent.toSet())
        failB = false
        clock.now = clock.now.plusSeconds(61)
        dispatcher().execute()
        assertEquals(1, sent.count { it == "a" })
        assertEquals(2, sent.count { it == "b" })
        assertEquals("DONE", jdbc.queryForObject("select push_status from notifications", String::class.java))
    }

    @Test fun `cancel and current eligibility prevent stale provider sends`() {
        work.execute { repository.register(device("a")) }
        enqueue()
        val calls = AtomicInteger()
        val transport =
            AndroidPushTransport { _, _ ->
                calls.incrementAndGet()
                PushSendOutcome(true, "ok")
            }
        DispatchPushNotificationsService(
            repositories,
            work,
            PushNotificationEligibility {
                _,
                _,
                _,
                _,
                ->
                false
            },
            transport,
            clock,
        ).execute()
        assertEquals(0, calls.get())
        assertEquals("CANCELLED", jdbc.queryForObject("select push_status from notifications", String::class.java))
    }

    @Test fun `extended SLA persists new expiry and retries only undelivered devices after old deadline`() {
        work.execute {
            repository.register(device("a"))
            repository.register(device("b"))
        }
        enqueue()
        val original = clock.instant()
        var deadline = original.plusSeconds(900)
        var failB = true
        clock.now = original.plusSeconds(601)
        val sent = mutableListOf<Pair<String, Instant>>()
        val policy =
            object : PushNotificationEligibility {
                override fun eligible(
                    accommodationId: String,
                    requestId: String,
                    staffId: String,
                    kind: String,
                ) = true

                override fun deliveryPolicy(
                    accommodationId: String,
                    requestId: String,
                    staffId: String,
                    kind: String,
                ) = PushNotificationDeliveryPolicy(true, deadline)
            }
        val transport =
            AndroidPushTransport { intent, device ->
                sent += device.id to intent.expiresAt
                if (device.id == "b" && failB) PushSendOutcome(false, errorCode = "UNAVAILABLE") else PushSendOutcome(true, "ok")
            }

        fun dispatcher() = DispatchPushNotificationsService(repositories, work, policy, transport, clock)
        dispatcher().execute()
        assertEquals(deadline, jdbc.queryForObject("select expires_at from notifications", java.sql.Timestamp::class.java)!!.toInstant())
        assertEquals("PENDING", jdbc.queryForObject("select push_status from notifications", String::class.java))
        clock.now = original.plusSeconds(662)
        deadline = original.plusSeconds(720)
        failB = false
        dispatcher().execute()
        assertEquals(
            mapOf("a" to listOf(original.plusSeconds(900)), "b" to listOf(original.plusSeconds(900), deadline)),
            sent.groupBy({ it.first }, { it.second }),
        )
        assertEquals(deadline, jdbc.queryForObject("select expires_at from notifications", java.sql.Timestamp::class.java)!!.toInstant())
        assertEquals("DONE", jdbc.queryForObject("select push_status from notifications", String::class.java))
        deadline = original.plusSeconds(1200)
        clock.now = original.plusSeconds(800)
        dispatcher().execute()
        assertEquals(3, sent.size)
    }

    @Test fun `shortened SLA persists cancellation without delivering an otherwise unexpired intent`() {
        work.execute { repository.register(device("a")) }
        enqueue()
        val deadline = clock.instant()
        val policy =
            object : PushNotificationEligibility {
                override fun eligible(
                    accommodationId: String,
                    requestId: String,
                    staffId: String,
                    kind: String,
                ) = true

                override fun deliveryPolicy(
                    accommodationId: String,
                    requestId: String,
                    staffId: String,
                    kind: String,
                ) = PushNotificationDeliveryPolicy(true, deadline)
            }
        var sends = 0
        DispatchPushNotificationsService(
            repositories,
            work,
            policy,
            AndroidPushTransport {
                _,
                _,
                ->
                sends++
                PushSendOutcome(true)
            },
            clock,
        ).execute()
        assertEquals(0, sends)
        assertEquals("CANCELLED", jdbc.queryForObject("select push_status from notifications", String::class.java))
        assertEquals(deadline, jdbc.queryForObject("select expires_at from notifications", java.sql.Timestamp::class.java)!!.toInstant())
    }

    @Test fun `concurrent aftercommit and scheduler dispatch cannot resend in-flight delivery`() {
        work.execute { repository.register(device("a")) }
        enqueue()
        val calls = AtomicInteger()
        val entered = CountDownLatch(1)
        val release = CountDownLatch(1)
        val transport =
            AndroidPushTransport {
                _,
                _,
                ->
                calls.incrementAndGet()
                entered.countDown()
                check(release.await(10, TimeUnit.SECONDS))
                PushSendOutcome(true, "ok")
            }
        val dispatcher =
            SerialPushDispatcher(
                DispatchPushNotificationsService(
                    repositories,
                    work,
                    PushNotificationEligibility {
                        _,
                        _,
                        _,
                        _,
                        ->
                        true
                    },
                    transport,
                    clock,
                ),
            )
        val pool = Executors.newFixedThreadPool(2)
        try {
            val first = pool.submit { dispatcher.execute() }
            assertTrue(entered.await(10, TimeUnit.SECONDS))
            clock.now = clock.now.plusSeconds(40)
            val second = pool.submit { dispatcher.execute() }
            release.countDown()
            first.get(10, TimeUnit.SECONDS)
            second.get(10, TimeUnit.SECONDS)
            assertEquals(1, calls.get())
        } finally {
            release.countDown()
            pool.shutdownNow()
        }
    }

    @Test fun `bottleneck alert reaches owner and staff inboxes once and pushes to each own device`() {
        val process =
            EnqueueProcessNotificationService(
                repositories,
                work,
                PushWakeup {},
                clock,
                NotificationBoundary(),
                NotificationUpdates {
                    _,
                    _,
                    ->
                },
            )
        val command =
            EnqueueProcessNotificationCommand(
                "hotel",
                "guest_service_request",
                "episode-1:PROCESS_BOTTLENECK",
                "PROCESS_BOTTLENECK",
                setOf("owner"),
                setOf("staff"),
                "Điểm nghẽn quy trình",
                "Guest service request: 2 bước chậm",
                clock.instant().plusSeconds(3600),
            )
        work.execute {
            repository.register(device("staff-phone"))
            ownerRepository.register(
                PushDevice.register("owner-phone", "hotel", "owner", "owner-phone", "fake-registration-token-owner-phone", clock.instant()),
            )
        }
        process.execute(command)
        process.execute(command)
        assertEquals(
            1,
            jdbc.queryForObject(
                "select count(*) from notifications where kind='PROCESS_BOTTLENECK' and " +
                    "process_id='guest_service_request' and request_id is null",
                Int::class.java,
            ),
        )
        assertEquals(
            1,
            jdbc.queryForObject(
                "select count(*) from owner_notifications where owner_id='owner' and process_id='guest_service_request'",
                Int::class.java,
            ),
        )
        val sent = mutableListOf<Triple<NotificationAudience, String, String>>()
        val transport =
            AndroidPushTransport {
                intent,
                device,
                ->
                sent += Triple(intent.audience, intent.recipientId, device.deviceId)
                assertEquals("guest_service_request", intent.processId)
                PushSendOutcome(true, "ok")
            }
        // Task eligibility is never consulted: a bottleneck has no task behind it.
        DispatchPushNotificationsService(
            repositories,
            work,
            PushNotificationEligibility {
                _,
                _,
                _,
                _,
                ->
                error("not a task")
            },
            transport,
            clock,
        ).execute()
        assertEquals(
            setOf(Triple(NotificationAudience.STAFF, "staff", "staff-phone"), Triple(NotificationAudience.OWNER, "owner", "owner-phone")),
            sent.toSet(),
        )
        assertEquals(2, sent.size)
        assertEquals("DONE", jdbc.queryForObject("select push_status from owner_notifications", String::class.java))
        assertEquals("DONE", jdbc.queryForObject("select push_status from notifications", String::class.java))
        val inbox = JdbcNotificationInboxRepository(jdbc, NotificationAudience.OWNER)
        assertEquals(1, inbox.unreadCount("owner", "hotel"))
        assertEquals("guest_service_request", inbox.page("owner", "hotel", true, null, 10).single().processId)
        assertEquals(1, inbox.markAllRead("owner", "hotel", clock.instant()))
        assertEquals(0, inbox.unreadCount("owner", "hotel"))
    }

    @Test fun `a guest checkout request reaches the staff inbox once and pushes without a task behind it`() {
        val checkout =
            EnqueueCheckoutRequestNotificationService(
                repositories,
                work,
                PushWakeup {},
                clock,
                NotificationBoundary(),
                NotificationUpdates {
                    _,
                    _,
                    ->
                },
            )
        val command =
            EnqueueCheckoutRequestNotificationCommand(
                "hotel",
                "checkout-request:co-1",
                setOf("staff"),
                "Khách yêu cầu trả phòng",
                "Đặt phòng BK-1 · phòng 101",
                clock.instant().plusSeconds(3600),
                mapOf("bookingId" to "b-1", "bookingCode" to "BK-1", "roomCodes" to "101"),
            )
        work.execute { repository.register(device("staff-phone")) }
        checkout.execute(command)
        checkout.execute(command)
        assertEquals(
            1,
            jdbc.queryForObject(
                "select count(*) from notifications where kind='CHECKOUT_REQUESTED' and request_id is null and process_id is null " +
                    "and params->>'bookingId' = 'b-1'",
                Int::class.java,
            ),
        )
        val sent = mutableListOf<String>()
        DispatchPushNotificationsService(
            repositories,
            work,
            PushNotificationEligibility { _, _, _, _ -> error("not a task") },
            AndroidPushTransport { intent, device ->
                sent += "${intent.kind}:${device.deviceId}"
                PushSendOutcome(true, "ok")
            },
            clock,
        ).execute()
        assertEquals(listOf("CHECKOUT_REQUESTED:staff-phone"), sent)
        assertEquals("DONE", jdbc.queryForObject("select push_status from notifications", String::class.java))
    }

    @Test fun `a device token follows the identity that signed in last`() {
        work.execute { repository.register(device("phone")) }
        work.execute {
            ownerRepository.register(
                PushDevice.register("owner-phone", "hotel", "owner", "phone", "fake-registration-token-phone", clock.instant()),
            )
        }
        assertTrue(repository.devices("staff", "hotel").isEmpty())
        assertEquals(1, ownerRepository.devices("owner", "hotel").size)
        work.execute { repository.register(device("phone")) }
        assertTrue(ownerRepository.devices("owner", "hotel").isEmpty())
        assertEquals(1, repository.devices("staff", "hotel").size)
    }

    @Test fun `device language persists updates on re-registration and is kept when omitted`() {
        fun language(deviceId: String) =
            jdbc.queryForObject("select language from notification_push_devices where device_id=?", String::class.java, deviceId)
        work.execute { repository.register(device("legacy")) }
        assertEquals("vi", language("legacy"))
        val phone = PushDevice.register("phone", "hotel", "staff", "phone", "fake-registration-token-phone", clock.instant(), "ko")
        assertEquals("ko", work.execute { repository.register(phone) }.language)
        assertEquals("ko", repository.devices("staff", "hotel").single { it.deviceId == "phone" }.language)
        work.execute { repository.register(phone.copyLanguage("en")) }
        assertEquals("en", language("phone"))
        // A client that omits the language keeps the stored one; the default only applies to the insert.
        assertEquals("en", work.execute { repository.register(device("phone"), keepLanguage = true) }.language)
        assertEquals("en", language("phone"))
        assertThrows(Exception::class.java) {
            jdbc.update("update notification_push_devices set language='fr' where device_id='phone'")
        }
    }

    @Test fun `notification params round-trip through storage push dispatch and both inboxes`() {
        val params = mapOf("processName" to "Checkout", "attentionCount" to 3, "status" to "open")
        val process =
            EnqueueProcessNotificationService(
                repositories,
                work,
                PushWakeup {},
                clock,
                NotificationBoundary(),
                NotificationUpdates {
                    _,
                    _,
                    ->
                },
            )
        process.execute(
            EnqueueProcessNotificationCommand(
                "hotel",
                "checkout",
                "episode-2:PROCESS_BOTTLENECK",
                "PROCESS_BOTTLENECK",
                setOf("owner"),
                setOf("staff"),
                "Điểm nghẽn quy trình",
                "Checkout: 3 bước chậm",
                clock.instant().plusSeconds(3600),
                params,
            ),
        )
        enqueue()
        assertEquals(
            params,
            JdbcNotificationInboxRepository(jdbc, NotificationAudience.OWNER).page("owner", "hotel", true, null, 10).single().params,
        )
        val staffInbox = JdbcNotificationInboxRepository(jdbc).page("staff", "hotel", true, null, 10)
        assertEquals(params, staffInbox.single { it.kind == "PROCESS_BOTTLENECK" }.params)
        assertEquals(emptyMap<String, Any>(), staffInbox.single { it.kind == "TASK_AVAILABLE" }.params)
        assertEquals(1, jdbc.queryForObject("select count(*) from notifications where params is null", Int::class.java))
        work.execute { repository.register(device("staff-phone")) }
        val sent = mutableListOf<Map<String, Any>>()
        DispatchPushNotificationsService(
            repositories,
            work,
            PushNotificationEligibility { _, _, _, _ -> true },
            AndroidPushTransport { intent, _ ->
                if (intent.kind == "PROCESS_BOTTLENECK") sent += intent.params
                PushSendOutcome(true, "ok")
            },
            clock,
        ).execute()
        assertEquals(listOf(params), sent)
    }

    @Test fun `deleting a pushed task removes its notifications and deliveries but keeps devices and other tasks`() {
        jdbc.update(
            "insert into requests(id,accommodation_id,category,content,status,origin,created_at," +
                "updated_at) values('other','hotel','supplies','Other','broadcasted','manual',now(),now())",
        )
        work.execute {
            repository.register(device("a"))
            repository.register(device("b"))
        }
        enqueue()
        notifications.execute(
            EnqueueStaffNotificationCommand(
                "hotel",
                "other",
                "other-event",
                "TASK_AVAILABLE",
                setOf("staff"),
                "Other",
                "Preview",
                clock.instant().plusSeconds(600),
            ),
        )
        // Device b fails retryably: the deleted task leaves one SENT and one PENDING delivery behind it.
        val transport =
            AndroidPushTransport { _, device ->
                if (device.deviceId == "b") PushSendOutcome(false, errorCode = "UNAVAILABLE") else PushSendOutcome(true, "ok")
            }
        DispatchPushNotificationsService(repositories, work, PushNotificationEligibility { _, _, _, _ -> true }, transport, clock)
            .execute()
        assertEquals(
            listOf("PENDING", "SENT"),
            jdbc.queryForList(
                "select d.status from notification_push_deliveries d join notifications n on n.id=d.notification_id " +
                    "where n.request_id='request' order by d.status",
                String::class.java,
            ),
        )
        val changed = mutableListOf<String>()
        val cleanup =
            DeleteTaskNotificationsService(
                JdbcTaskNotificationCleanup(jdbc),
                work,
                NotificationUpdates { accommodationId, recipient -> changed += accommodationId + "/" + recipient.id },
                NotificationBoundary(),
            )

        cleanup.execute(DeleteTaskNotificationsCommand("hotel", "request"))

        assertEquals(listOf("hotel/staff"), changed)
        assertEquals(
            listOf("other"),
            jdbc.queryForList("select request_id from notifications", String::class.java),
        )
        assertEquals(
            2,
            jdbc.queryForObject(
                "select count(*) from notification_push_deliveries d join notifications n on n.id=d.notification_id " +
                    "where n.request_id='other'",
                Int::class.java,
            ),
        )
        assertEquals(2, jdbc.queryForObject("select count(*) from notification_push_deliveries", Int::class.java))
        assertEquals(2, jdbc.queryForObject("select count(*) from notification_push_devices where is_active", Int::class.java))
        // Deleting it again finds nothing and tells no inbox.
        cleanup.execute(DeleteTaskNotificationsCommand("hotel", "request"))
        assertEquals(1, changed.size)
    }

    @Test fun `resolving a task's offers marks them read once and leaves other kinds and the owner inbox alone`() {
        enqueue()
        val inbox = JdbcNotificationInboxRepository(jdbc)
        val at = clock.instant().plusSeconds(5)

        assertEquals(emptySet<String>(), inbox.resolveTask("hotel", "request", setOf("TASK_ASSIGNED"), at))
        assertEquals(1L, inbox.unreadCount("staff", "hotel"))
        assertEquals(setOf("staff"), inbox.resolveTask("hotel", "request", setOf("TASK_AVAILABLE", "TASK_REMINDER"), at))
        assertEquals(0L, inbox.unreadCount("staff", "hotel"))
        assertEquals(emptySet<String>(), inbox.resolveTask("hotel", "request", setOf("TASK_AVAILABLE"), at.plusSeconds(1)))
        assertEquals(
            java.sql.Timestamp.from(at),
            jdbc.queryForObject("select read_at from notifications", java.sql.Timestamp::class.java),
        )
        assertEquals(
            emptySet<String>(),
            JdbcNotificationInboxRepository(jdbc, NotificationAudience.OWNER).resolveTask("hotel", "request", setOf("TASK_AVAILABLE"), at),
        )
    }

    @Test fun `an excluded kind stays out of the listing, the unread count and read-all`() {
        enqueue()
        val silent = NotificationUpdates { _, _ -> }
        EnqueueGuestQrReadyNotificationService(repositories, work, PushWakeup {}, clock, NotificationBoundary(), silent)
            .execute(
                EnqueueGuestQrReadyNotificationCommand(
                    "hotel",
                    "guest-qr:stay",
                    "staff",
                    "QR",
                    "Room 101",
                    clock.instant().plusSeconds(600),
                    mapOf("reservationId" to "stay", "roomCode" to "101"),
                ),
            )
        val inbox = JdbcNotificationInboxRepository(jdbc)
        val desk = setOf("GUEST_QR_READY", "PROCESS_BOTTLENECK")

        assertEquals(listOf("TASK_AVAILABLE"), inbox.page("staff", "hotel", true, null, 10, desk).map { it.kind })
        assertEquals(1L, inbox.unreadCount("staff", "hotel", desk))
        assertEquals(1, inbox.markAllRead("staff", "hotel", clock.instant(), desk))
        assertEquals(0L, inbox.unreadCount("staff", "hotel", desk))
        assertEquals(listOf("GUEST_QR_READY"), inbox.page("staff", "hotel", true, null, 10).map { it.kind })
        assertEquals(1L, inbox.unreadCount("staff", "hotel"))
    }

    @Test fun `a task deleted while its push is with the provider records no outcome and fails nothing`() {
        work.execute { repository.register(device("a")) }
        enqueue()
        val cleanup = JdbcTaskNotificationCleanup(jdbc)
        val failures = mutableListOf<String>()
        val transport =
            AndroidPushTransport { _, _ ->
                assertEquals(setOf("staff"), work.execute { cleanup.delete("hotel", "request") })
                PushSendOutcome(true, "ok")
            }
        DispatchPushNotificationsService(
            repositories,
            work,
            PushNotificationEligibility { _, _, _, _ -> true },
            transport,
            clock,
            RuntimeTelemetry { operation, id, failure -> failures += "$operation $id $failure" },
        ).execute()

        assertEquals(emptyList<String>(), failures)
        assertEquals(0, jdbc.queryForObject("select count(*) from notifications", Int::class.java))
        assertEquals(0, jdbc.queryForObject("select count(*) from notification_push_deliveries", Int::class.java))
    }

    private fun PushDevice.copyLanguage(language: String) =
        PushDevice.register(id, accommodationId, recipientId, deviceId, token, clock.instant(), language)

    class MutableClock : Clock() {
        var now = Instant.parse("2026-09-07T00:00:00Z")

        override fun instant() = now

        override fun getZone() = ZoneOffset.UTC

        override fun withZone(zone: ZoneId) = this
    }
}
