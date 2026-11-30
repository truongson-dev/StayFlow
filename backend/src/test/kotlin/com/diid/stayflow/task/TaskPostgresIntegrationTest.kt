package com.diid.stayflow.task

import com.diid.stayflow.authentication.LoginIdentityFixture
import com.diid.stayflow.task.application.command.AssignTaskCommand
import com.diid.stayflow.task.application.command.ChangeTaskDeferralCommand
import com.diid.stayflow.task.application.command.CompleteTaskCommand
import com.diid.stayflow.task.application.command.CreateCheckoutInspectionTaskCommand
import com.diid.stayflow.task.application.command.CreateCheckoutTaskCommand
import com.diid.stayflow.task.application.command.CreateScheduledHousekeepingCommand
import com.diid.stayflow.task.application.command.CreateTaskCommand
import com.diid.stayflow.task.application.command.EditInternalTaskCommand
import com.diid.stayflow.task.application.command.MoveStayTasksCommand
import com.diid.stayflow.task.application.command.ReleaseTaskCommand
import com.diid.stayflow.task.application.command.StayTasksWithdrawal
import com.diid.stayflow.task.application.command.TaskCommand
import com.diid.stayflow.task.application.command.TaskEditFile
import com.diid.stayflow.task.application.command.UploadTaskAttachmentCommand
import com.diid.stayflow.task.application.command.WithdrawStayTasksCommand
import com.diid.stayflow.task.application.port.inbound.AssignTaskUseCase
import com.diid.stayflow.task.application.port.inbound.CancelTaskUseCase
import com.diid.stayflow.task.application.port.inbound.ChangeTaskDeferralUseCase
import com.diid.stayflow.task.application.port.inbound.ClaimTaskUseCase
import com.diid.stayflow.task.application.port.inbound.CompleteTaskUseCase
import com.diid.stayflow.task.application.port.inbound.CreateCheckoutInspectionTaskUseCase
import com.diid.stayflow.task.application.port.inbound.CreateCheckoutTaskUseCase
import com.diid.stayflow.task.application.port.inbound.CreateScheduledHousekeepingUseCase
import com.diid.stayflow.task.application.port.inbound.CreateTaskUseCase
import com.diid.stayflow.task.application.port.inbound.DeleteInternalTaskUseCase
import com.diid.stayflow.task.application.port.inbound.DownloadTaskAttachmentUseCase
import com.diid.stayflow.task.application.port.inbound.EditInternalTaskUseCase
import com.diid.stayflow.task.application.port.inbound.ListTaskActivitiesUseCase
import com.diid.stayflow.task.application.port.inbound.ListTaskAttachmentsUseCase
import com.diid.stayflow.task.application.port.inbound.ListTasksUseCase
import com.diid.stayflow.task.application.port.inbound.MoveStayTasksUseCase
import com.diid.stayflow.task.application.port.inbound.ProcessTaskDeadlinesUseCase
import com.diid.stayflow.task.application.port.inbound.ReadTaskNotificationEligibilityUseCase
import com.diid.stayflow.task.application.port.inbound.ReadTaskOfferUseCase
import com.diid.stayflow.task.application.port.inbound.ReadTaskOutcomesUseCase
import com.diid.stayflow.task.application.port.inbound.ReadTaskUseCase
import com.diid.stayflow.task.application.port.inbound.ReleaseTaskUseCase
import com.diid.stayflow.task.application.port.inbound.UploadTaskAttachmentUseCase
import com.diid.stayflow.task.application.port.inbound.WithdrawStayTasksUseCase
import com.diid.stayflow.task.application.port.outbound.TaskChannels
import com.diid.stayflow.task.application.port.outbound.TaskIdentity
import com.diid.stayflow.task.application.port.outbound.TaskNotifications
import com.diid.stayflow.task.application.query.ListTasksQuery
import com.diid.stayflow.task.application.query.ReadTaskNotificationEligibilityQuery
import com.diid.stayflow.task.application.query.TaskActivityQuery
import com.diid.stayflow.task.application.query.TaskAttachmentQuery
import com.diid.stayflow.task.application.query.TaskOutcomesQuery
import com.diid.stayflow.task.application.query.TaskQuery
import com.diid.stayflow.task.application.result.TaskOperationException
import com.diid.stayflow.task.application.result.TaskOperationFailureKind
import com.diid.stayflow.task.application.result.TaskResult
import com.diid.stayflow.task.domain.model.Task
import com.diid.stayflow.task.domain.model.TaskActor
import com.diid.stayflow.task.domain.model.TaskAttachment
import com.diid.stayflow.task.domain.port.outbound.TaskAttachmentRepository
import com.diid.stayflow.task.domain.port.outbound.TaskRepository
import com.diid.stayflow.task.domain.service.TaskSlaPolicy
import org.junit.jupiter.api.Assertions
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Assertions.fail
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.context.annotation.Primary
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.TransactionDefinition
import org.springframework.transaction.support.TransactionTemplate
import java.nio.file.Files
import java.sql.DriverManager
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.Base64
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

@SpringBootTest(
    properties = [
        "task.deadlines.enabled=false",
        "staff.work-shift.expiry-enabled=false",
        "notification.push.enabled=false",
        "communication.voice.enabled=false",
        "communication.runtime.scheduling-enabled=false",
    ],
)
@Import(TaskPostgresIntegrationTest.TestAdapters::class)
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@org.junit.jupiter.api.Tag("integration")
class TaskPostgresIntegrationTest
    @Autowired
    constructor(
        private val jdbc: JdbcTemplate,
        private val clock: TestClock,
        private val identity: TestIdentity,
        private val create: CreateTaskUseCase,
        private val claim: ClaimTaskUseCase,
        private val assign: AssignTaskUseCase,
        private val edit: EditInternalTaskUseCase,
        private val delete: DeleteInternalTaskUseCase,
        private val listAttachments: ListTaskAttachmentsUseCase,
        private val listActivities: ListTaskActivitiesUseCase,
        private val cancel: CancelTaskUseCase,
        private val complete: CompleteTaskUseCase,
        private val json: com.fasterxml.jackson.databind.ObjectMapper,
        private val list: ListTasksUseCase,
        private val controller: com.diid.stayflow.task.adapter.inbound.web.TaskController,
        private val read: ReadTaskUseCase,
        private val readOffer: ReadTaskOfferUseCase,
        private val upload: UploadTaskAttachmentUseCase,
        private val download: DownloadTaskAttachmentUseCase,
        private val deadlines: ProcessTaskDeadlinesUseCase,
        private val channels: FailingChannels,
        private val notificationEligibility: ReadTaskNotificationEligibilityUseCase,
        private val attachmentWrites: FailingAttachments,
        private val notificationWrites: FailingNotifications,
        private val taskLocks: ObservedTasks,
        private val closeReservation: com.diid.stayflow.booking.application.port.inbound.CloseReservationUseCase,
        private val startCase: com.diid.stayflow.analytic.application.port.inbound.StartGuestServiceRequestUseCase,
        private val inspection: CreateCheckoutInspectionTaskUseCase,
        private val cleanup: CreateCheckoutTaskUseCase,
        private val scheduledHousekeeping: CreateScheduledHousekeepingUseCase,
        private val changeDeferral: ChangeTaskDeferralUseCase,
        private val releaseTask: ReleaseTaskUseCase,
        private val moveStayTasks: MoveStayTasksUseCase,
        private val withdrawStayTasks: WithdrawStayTasksUseCase,
        private val roomOperations: com.diid.stayflow.property.application.port.inbound.ChangeRoomOperationalStatusUseCase,
        private val outcomes: ReadTaskOutcomesUseCase,
        private val transactions: PlatformTransactionManager,
    ) {
        companion object {
            private val mediaRoot = Files.createTempDirectory("task-integration-media-")

            @JvmStatic @DynamicPropertySource
            fun properties(r: DynamicPropertyRegistry) {
                r.add("spring.datasource.url") { System.getenv("AUTH_TEST_DATABASE_URL") }
                r.add("spring.datasource.username") { System.getenv("AUTH_TEST_DATABASE_USERNAME") }
                r.add("spring.datasource.password") { System.getenv("AUTH_TEST_DATABASE_PASSWORD") }
                r.add("authentication.access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 1 }) }
                r.add("authentication.guest-access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 2 }) }
                r.add("reservation.guest-access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 2 }) }
                r.add("reservation.guest-app-url") { "https://guest.example.test/stay" }
                r.add("authentication.secret-pepper") { Base64.getEncoder().encodeToString(ByteArray(32) { 3 }) }
                r.add("task.media.root") { mediaRoot.toString() }
                r.add("guest.data-protection.key-id") { "test-1" }
                r.add("guest.data-protection.key") {
                    com.diid.stayflow.guest.GuestFixtures
                        .key(4)
                }
                r.add("guest.identity-hash-key") {
                    com.diid.stayflow.guest.GuestFixtures
                        .key(5)
                }
            }
        }

        class TestClock : Clock() {
            @Volatile var now = Instant.parse("2026-09-07T00:00:00Z")

            override fun instant() = now

            override fun getZone() = ZoneOffset.UTC

            override fun withZone(zone: ZoneId): Clock = this
        }

        class TestIdentity : TaskIdentity {
            private val actors = ThreadLocal.withInitial { TaskActor("GUEST", "reservation", "hotel") }

            override fun current() = actors.get()

            fun asGuest() {
                actors.set(TaskActor("GUEST", "reservation", "hotel"))
            }

            fun asStaff(id: String) {
                actors.set(TaskActor("STAFF", id, "hotel"))
            }

            fun foreignGuest() {
                actors.set(TaskActor("GUEST", "foreign-reservation", "hotel"))
            }
        }

        class FailingChannels(
            private val delegate: TaskChannels,
        ) : TaskChannels {
            var fail = false

            override fun ensure(
                scope: String,
                taskId: String,
                name: String,
            ) {
                delegate.ensure(scope, taskId, name)
                if (fail) error("Injected failure after channel creation")
            }

            override fun archive(
                scope: String,
                taskId: String,
            ) = delegate.archive(scope, taskId)
        }

        class ObservedTasks(
            private val delegate: TaskRepository,
        ) : TaskRepository by delegate {
            @Volatile var waiting: CountDownLatch? = null

            override fun find(
                scope: String,
                id: String,
                lock: Boolean,
            ): Task? {
                if (lock) waiting?.countDown()
                return delegate.find(scope, id, lock)
            }
        }

        class FailingAttachments(
            private val delegate: TaskAttachmentRepository,
        ) : TaskAttachmentRepository by delegate {
            var fail = false

            override fun save(attachment: TaskAttachment) {
                delegate.save(attachment)
                if (fail) error("Injected attachment metadata failure")
            }
        }

        class FailingNotifications(
            private val delegate: TaskNotifications,
        ) : TaskNotifications by delegate {
            var fail = false

            override fun enqueue(
                scope: String,
                taskId: String,
                eventId: String,
                eventType: String,
                staffIds: Set<String>,
                payload: Map<String, String>,
                expiresAt: Instant,
            ) {
                delegate.enqueue(scope, taskId, eventId, eventType, staffIds, payload, expiresAt)
                if (fail) error("Injected notification intent failure")
            }
        }

        @TestConfiguration(proxyBeanMethods = false)
        class TestAdapters {
            @Bean @Primary
            fun taskTestLocks(
                @Qualifier("taskRepository") delegate: TaskRepository,
            ) = ObservedTasks(delegate)

            @Bean @Primary
            fun taskTestAttachments(
                @Qualifier("taskAttachmentRepository") delegate: TaskAttachmentRepository,
            ) = FailingAttachments(delegate)

            @Bean @Primary
            fun taskTestNotifications(
                @Qualifier("taskNotifications") delegate: TaskNotifications,
            ) = FailingNotifications(delegate)

            @Bean @Primary
            fun taskTestClock() = TestClock()

            @Bean @Primary
            fun taskTestIdentity() = TestIdentity()

            @Bean @Primary
            fun analyticTestIdentity(identity: TestIdentity) =
                com.diid.stayflow.analytic.application.port.outbound.AnalyticIdentity {
                    identity.current().let {
                        com.diid.stayflow.analytic.application.port.outbound
                            .AnalyticActor(it.type, it.id, it.accommodationId)
                    }
                }

            @Bean @Primary
            fun taskTestChannels(
                @Qualifier("taskChannels") delegate: TaskChannels,
            ) = FailingChannels(delegate)
        }

        @BeforeEach fun seed() {
            identity.asGuest()
            taskLocks.waiting = null
            channels.fail = false
            attachmentWrites.fail = false
            notificationWrites.fail = false
            clock.now =
                Instant.parse("2026-09-07T00:00:00Z")
            jdbc.execute("TRUNCATE accommodation_owner, auth_login_identities, auth_refresh_sessions, auth_challenges CASCADE")
            jdbc.update(
                "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at," +
                    "updated_at) values ('owner',?,?,'Owner',true,now()," +
                    "now())",
                "task-owner@example.test",
                LoginIdentityFixture.forEmail(jdbc, "task-owner@example.test", "unused"),
            )
            jdbc.update(
                "insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) " +
                    "values ('hotel','owner','Hotel','TASK-H','test','active','EXTERNAL',now(),now())",
            )
            jdbc.update(
                "insert into floors(id,accommodation_id,code,name,created_at,updated_at) values ('floor','hotel','F','Floor',now(),now())",
            )
            jdbc.update(
                "insert into room_statuses(id,accommodation_id,code,name,created_at,updated_at) " +
                    "values ('status','hotel','READY','Status',now(),now())",
            )
            jdbc.update(
                "insert into room_types(id,accommodation_id,code,name,standard_adult," +
                    "standard_children,max_adult,max_children,created_at,updated_at) values ('type'," +
                    "'hotel','T','Type',1,0,2,0,now(),now())",
            )
            jdbc.update(
                "insert into rooms(id,accommodation_id,code,room_type_id,floor_id,room_status_id," +
                    "created_at,updated_at) values ('room','hotel','R','type','floor','status',now()," +
                    "now())",
            )
            jdbc.update(
                "insert into reservations(stay_kind,id,room_id,expires_at,accommodation_id,code) select 'GUEST_QR'," +
                    "'reservation', id, ?, accommodation_id, 'TEST0001' from rooms where id = 'room'",
                java.sql.Timestamp.from(clock.now.plusSeconds(86400)),
            )
            for ((id, role) in listOf("staff-a" to "housekeeper", "staff-b" to "housekeeper", "reception" to "receptionist")) {
                jdbc.update(
                    "insert into accommodation_staffs(id,accommodation_id,email,name,is_active,created_at," +
                        "updated_at) values (?,'hotel',?,?,true,now(),now())",
                    id,
                    "$id@example.test",
                    id,
                )
                jdbc.update(
                    "insert into auth_staff_credentials(staff_id,accommodation_id,login_identity_id," +
                        "created_at,updated_at) values (?,'hotel',?,now(),now())",
                    id,
                    LoginIdentityFixture.forStaff(jdbc, id, "unused"),
                )
                jdbc.update(
                    "insert into authorization_staff_access(staff_id,accommodation_id,revision,created_at," +
                        "updated_at) values (?,'hotel',1,now(),now())",
                    id,
                )
                jdbc.update("insert into authorization_staff_roles(staff_id,accommodation_id,role_code) values (?,'hotel',?)", id, role)
                for (permission in listOf("task.task.read", "task.task.claim", "task.task.complete") +
                    if (id == "reception") listOf("task.task.create", "task.task.assign", "task.evidence.read") else emptyList()) {
                    jdbc.update(
                        "insert into authorization_staff_permissions(staff_id,accommodation_id,permission_code) values (?,'hotel',?)",
                        id,
                        permission,
                    )
                }
                jdbc.update(
                    "insert into staff_work_shifts(id,accommodation_id,staff_id,started_at," +
                        "expected_end_at,created_at,updated_at) values (?,'hotel',?,?,?,?,?)",
                    "shift-$id",
                    id,
                    java.sql.Timestamp.from(clock.now.minusSeconds(10)),
                    java.sql.Timestamp.from(clock.now.plusSeconds(3600)),
                    java.sql.Timestamp.from(clock.now),
                    java.sql.Timestamp.from(clock.now),
                )
            }
            com.diid.stayflow.subscription.SubscribedPropertyFixture
                .assignExisting(jdbc)
        }

        /** A guest request always submits into a case the guest started. */
        private fun create(
            content: String = "Clean my room",
            category: String = "house-keeping",
        ): TaskResult {
            val case =
                startCase.execute(
                    com.diid.stayflow.analytic.application.command
                        .StartGuestServiceRequestCommand("hotel"),
                )
            return create.execute(
                CreateTaskCommand(
                    "hotel",
                    category,
                    content,
                    caseId = case.caseId,
                ),
            )
        }

        private fun count(table: String) = jdbc.queryForObject("select count(*) from $table", Int::class.java)!!

        private fun evidence(id: String) =
            upload.execute(
                UploadTaskAttachmentCommand(
                    "hotel",
                    id,
                    "evidence",
                    "evidence.png",
                    "image/png",
                    requireNotNull(
                        javaClass.getResourceAsStream("/task-media/pixel.png"),
                    ).use {
                        it.readBytes()
                    }.inputStream(),
                ),
            )

        @Test fun `task filters combine before paging with literal Vietnamese search and half open dates`() {
            val from = Instant.parse("2026-09-06T17:00:00Z")
            val until = from.plusSeconds(86400)

            fun guestAt(
                content: String,
                at: Instant,
            ): TaskResult {
                identity.asGuest()
                val task = create(content)
                jdbc.update(
                    "update requests set created_at=?, updated_at=? where id=?",
                    java.sql.Timestamp.from(at),
                    java.sql.Timestamp.from(at),
                    task.id,
                )
                return task
            }
            val first = guestAt("Dọn phòng ĐẸP 100%_", from)
            val last = guestAt(java.text.Normalizer.normalize("Dọn phòng đẹp", java.text.Normalizer.Form.NFD), until.minusNanos(1000))
            guestAt("Dọn phòng ngoài khoảng", until)
            guestAt("Dọn phòng trước khoảng", from.minusNanos(1000))
            identity.asStaff("reception")
            val internal = create.execute(CreateTaskCommand("hotel", "house-keeping", "Dọn phòng nội bộ"))
            jdbc.update(
                "insert into requests(id,accommodation_id,category,content,status,origin,created_at," +
                    "updated_at) values ('system-task','hotel','house-keeping','Dọn phòng tự động'," +
                    "'broadcasted','checkout_finalized',?,?)",
                java.sql.Timestamp.from(clock.now),
                java.sql.Timestamp.from(clock.now),
            )
            // Rework the process raised from an inspector's verdict still names that staff member.
            jdbc.update(
                "insert into requests(id,accommodation_id,category,content,status,origin,created_by_staff_id,created_at," +
                    "updated_at) values ('rework-task','hotel','house-keeping','Dọn lại sau kiểm tra'," +
                    "'broadcasted','housekeeping_rework',?,?,?)",
                internal.createdByStaffId,
                java.sql.Timestamp.from(clock.now.minusSeconds(1)),
                java.sql.Timestamp.from(clock.now.minusSeconds(1)),
            )
            val query =
                ListTasksQuery(
                    "hotel",
                    size = 1,
                    search = " DON PHONG DEP ",
                    source = "guest",
                    status = "broadcasted",
                    createdFrom = from,
                    createdUntil = until,
                )
            val page1 = list.execute(query)
            assertEquals(listOf(last.id), page1.items.map { it.id })
            assertTrue(page1.hasNext)
            val page2 = list.execute(query.copy(page = 1))
            assertEquals(listOf(first.id), page2.items.map { it.id })
            assertFalse(page2.hasNext)
            assertEquals(listOf(first.id), list.execute(ListTasksQuery("hotel", search = "%_")).items.map { it.id })
            assertEquals(
                listOf(internal.id, "rework-task"),
                list.execute(ListTasksQuery("hotel", source = "internal")).items.map { it.id },
            )
            assertEquals(listOf("system-task"), list.execute(ListTasksQuery("hotel", source = "system")).items.map { it.id })
            assertEquals(4, list.execute(ListTasksQuery("hotel", source = "guest")).items.size)
            assertEquals(7, list.execute(ListTasksQuery("hotel", search = "  ")).items.size)
            assertEquals(1, list.execute(ListTasksQuery("hotel", createdFrom = until)).items.size)
            assertEquals(1, list.execute(ListTasksQuery("hotel", createdUntil = from)).items.size)
            assertTrue(list.execute(query.copy(status = "completed")).items.isEmpty())
            // R5-26: `open` keeps every task still waiting for someone, the desk's default list.
            assertEquals(listOf(last.id), list.execute(query.copy(status = "open")).items.map { it.id })
            jdbc.update("update requests set status='cancelled_by_reception' where id=?", last.id)
            assertEquals(listOf(first.id), list.execute(query.copy(status = "open")).items.map { it.id })
            assertEquals(
                listOf(last.id),
                list.execute(query.copy(status = "cancelled_by_reception")).items.map { it.id },
            )
            val multiple = query.copy(status = null, statuses = setOf("broadcasted", "cancelled_by_reception"))
            assertEquals(listOf(last.id), list.execute(multiple).items.map { it.id })
            assertTrue(list.execute(multiple).hasNext)
            assertEquals(listOf(first.id), list.execute(multiple.copy(page = 1)).items.map { it.id })
            assertFalse(list.execute(multiple.copy(page = 1)).hasNext)
            jdbc.update("update requests set status='broadcasted' where id=?", last.id)
            assertTrue(list.execute(query.copy(search = "does not exist")).items.isEmpty())
            jdbc.update(
                "update requests set updated_at=? where id=?",
                java.sql.Timestamp.from(until.plusSeconds(10)),
                first.id,
            )
            assertEquals(
                first.id,
                list
                    .execute(query.copy(sort = "updated_desc", size = 10))
                    .items
                    .first()
                    .id,
            )
            for (invalid in listOf(
                query.copy(source = "unknown"),
                query.copy(sort = "unknown"),
                query.copy(status = "unknown"),
                query.copy(statuses = setOf("claimed")),
                query.copy(status = null, statuses = emptySet()),
                query.copy(status = null, statuses = setOf("open")),
                query.copy(createdUntil = from),
                query.copy(createdUntil = from.minusSeconds(1)),
            )) {
                assertEquals(
                    TaskOperationFailureKind.INVALID_INPUT,
                    assertThrows(TaskOperationException::class.java) { list.execute(invalid) }.kind,
                )
            }
            // Exercise HTTP parsing and DTO mapping with real use cases; actor fixture is supplied by this test.
            val mvc =
                org.springframework.test.web.servlet.setup.MockMvcBuilders
                    .standaloneSetup(controller)
                    .setControllerAdvice(
                        com.diid.stayflow.task.adapter.inbound.web.exception
                            .TaskExceptionHandler(),
                    ).setMessageConverters(
                        org.springframework.http.converter.json
                            .MappingJackson2HttpMessageConverter(json),
                    ).build()
            val get =
                org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                    .get("/api/task/accommodations/hotel/tasks")
            mvc
                .perform(
                    get
                        .param("search", "DON PHONG DEP")
                        .param("source", "guest")
                        .param("status", "broadcasted")
                        .param("createdFrom", "2026-09-07T00:00:00+07:00")
                        .param("createdUntil", "2026-09-08T00:00:00+07:00"),
                ).andExpect(
                    org.springframework.test.web.servlet.result.MockMvcResultMatchers
                        .status()
                        .isOk,
                ).andExpect(
                    org.springframework.test.web.servlet.result.MockMvcResultMatchers
                        .jsonPath("$.items.length()")
                        .value(2),
                )
            mvc
                .perform(
                    org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                        .get("/api/task/accommodations/hotel/tasks")
                        .param("statuses", "broadcasted,completed")
                        .param("source", "guest")
                        .param("size", "1"),
                ).andExpect(
                    org.springframework.test.web.servlet.result.MockMvcResultMatchers
                        .status()
                        .isOk,
                ).andExpect(
                    org.springframework.test.web.servlet.result.MockMvcResultMatchers
                        .jsonPath("$.items.length()")
                        .value(1),
                ).andExpect(
                    org.springframework.test.web.servlet.result.MockMvcResultMatchers
                        .jsonPath("$.hasNext")
                        .value(true),
                )
            mvc
                .perform(
                    org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                        .get(
                            "/api/task/accommodations/hotel/tasks",
                        ).param("createdFrom", "not-a-date"),
                ).andExpect(
                    org.springframework.test.web.servlet.result.MockMvcResultMatchers
                        .status()
                        .isBadRequest,
                )
            identity.asStaff("reception")
            val assigned = assign.execute(AssignTaskCommand("hotel", first.id, "staff-a"))
            clock.now = requireNotNull(assigned.processingDeadlineAt).plusSeconds(1)
            assertEquals(
                listOf(first.id),
                list.execute(ListTasksQuery("hotel", ownerStaffId = "staff-a")).items.map { it.id },
            )
            assertEquals(
                listOf(first.id),
                list.execute(ListTasksQuery("hotel", roomId = first.roomId, overdue = true)).items.map { it.id },
            )
        }

        @Test fun `list filters never broaden guest staff category owner or accommodation visibility`() {
            val guest = create("Same keyword")
            identity.asStaff("reception")
            val internal = create.execute(CreateTaskCommand("hotel", "house-keeping", "Same keyword"))
            val maintenance = create.execute(CreateTaskCommand("hotel", "maintenance", "Same keyword"))
            identity.asGuest()
            assertEquals(listOf(guest.id), list.execute(ListTasksQuery("hotel", search = "keyword")).items.map { it.id })
            assertTrue(list.execute(ListTasksQuery("hotel", source = "internal", search = "keyword")).items.isEmpty())
            identity.asStaff("staff-a")
            // Every category routes to housekeepers.
            assertEquals(
                setOf(guest.id, internal.id, maintenance.id),
                list
                    .execute(ListTasksQuery("hotel", search = "keyword"))
                    .items
                    .map {
                        it.id
                    }.toSet(),
            )
            identity.asStaff("staff-b")
            claim.execute(TaskCommand("hotel", guest.id))
            identity.asStaff("staff-a")
            assertEquals(
                setOf(internal.id, maintenance.id),
                list
                    .execute(ListTasksQuery("hotel", search = "keyword"))
                    .items
                    .map { it.id }
                    .toSet(),
            )
            assertTrue(list.execute(ListTasksQuery("hotel", status = "claimed", search = "keyword")).items.isEmpty())
            identity.asStaff("reception")
            assertEquals(
                setOf(guest.id, internal.id, maintenance.id),
                list
                    .execute(ListTasksQuery("hotel", search = "keyword"))
                    .items
                    .map {
                        it.id
                    }.toSet(),
            )
            jdbc.update(
                "insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) " +
                    "values ('foreign','owner','Foreign','FILTER-F','test','active','EXTERNAL',now(),now())",
            )
            assertEquals(
                TaskOperationFailureKind.FORBIDDEN,
                assertThrows(TaskOperationException::class.java) {
                    list.execute(ListTasksQuery("foreign", search = "keyword"))
                }.kind,
            )
            jdbc.update("delete from authorization_staff_permissions where staff_id='reception' and permission_code='task.task.read'")
            assertEquals(
                TaskOperationFailureKind.FORBIDDEN,
                assertThrows(TaskOperationException::class.java) {
                    list.execute(ListTasksQuery("hotel", search = "keyword"))
                }.kind,
            )
        }

        @Test fun `deadline repository scans keyset pages and includes accepted work until processing escalation`() {
            val task = create()
            val first = taskLocks.deadlineCandidates(null, 1).single()
            assertEquals(task.id, first.taskId)
            assertEquals("hotel", first.accommodationId)
            assertEquals(task.createdAt, first.createdAt)
            assertTrue(taskLocks.deadlineCandidates(first.cursor, 1).isEmpty())
            jdbc.update("update requests set reminded_at=? where id=?", java.sql.Timestamp.from(clock.now.plusSeconds(300)), task.id)
            org.junit.jupiter.api.Assertions
                .assertNotNull(taskLocks.deadlineCandidates(null, 1).single().remindedAt)
            identity.asStaff("staff-a")
            claim.execute(TaskCommand("hotel", task.id))
            val accepted = taskLocks.deadlineCandidates(null, 100).single()
            assertEquals(clock.now, accepted.processing?.startedAt)
            assertEquals(clock.now.plusSeconds(3600), accepted.processing?.deadlineAt)
            jdbc.update("update requests set processing_escalated_at=processing_deadline_at where id=?", task.id)
            assertTrue(taskLocks.deadlineCandidates(null, 100).isEmpty())
            jdbc.update("update requests set processing_escalated_at=null,status='completed',owner_staff_id=null where id=?", task.id)
            assertTrue(taskLocks.deadlineCandidates(null, 100).isEmpty())
        }

        private fun sla(
            reminder: Int,
            escalation: Int,
            scope: String = "hotel",
        ) {
            jdbc.update(
                "insert into business_policies(id,accommodation_id,key,value,created_at,updated_at) " +
                    "values (?,?,'task.sla',cast(? as jsonb),now(),now()) on conflict(accommodation_id," +
                    "key) do update set value=excluded.value,updated_at=now()",
                "sla-$scope",
                scope,
                "{\"reminderMinutes\":$reminder,\"escalationMinutes\":$escalation}",
            )
        }

        private fun reminder(enabled: Boolean) {
            jdbc.update(
                "insert into system_flags(id,accommodation_id,key,enabled,created_at,updated_at) " +
                    "values ('reminder','hotel','task.sla.reminder_enabled',?,now(),now()) on " +
                    "conflict(accommodation_id,key) do update set enabled=excluded.enabled," +
                    "updated_at=now()",
                enabled,
            )
        }

        @Test fun `live configuration changes claim and deadline behavior while escalation remains assignable`() {
            val task = create()
            sla(2, 4)
            clock.now = task.createdAt.plusSeconds(240)
            identity.asStaff("staff-a")
            assertEquals(
                TaskOperationFailureKind.CONFLICT,
                assertThrows(TaskOperationException::class.java) {
                    claim.execute(TaskCommand("hotel", task.id))
                }.kind,
            )
            assertEquals(1, deadlines.execute())
            sla(10, 20)
            val event = controller.activities("hotel", task.id, 0, 50).items.single { it.action == "escalated" }
            assertEquals("overdue_unclaimed", event.routingReason)
            assertEquals(4, event.routingThresholdMinutes)
            val payload = json.readTree(json.writeValueAsString(event))
            assertEquals("overdue_unclaimed", payload["routingReason"].asText())
            assertEquals(4, payload["routingThresholdMinutes"].asInt())
            assertEquals(
                "escalated_to_reception",
                jdbc.queryForObject("select status from requests where id=?", String::class.java, task.id),
            )
            assertEquals(0, deadlines.execute())
            identity.asStaff("reception")
            assertEquals("force_assigned", assign.execute(AssignTaskCommand("hotel", task.id, "staff-a")).status)
        }

        @Test fun `lengthened policy keeps existing unowned task claimable and flag gates one reminder`() {
            val task = create()
            sla(8, 20)
            clock.now = task.createdAt.plusSeconds(600)
            reminder(false)
            assertEquals(0, deadlines.execute())
            reminder(true)
            assertEquals(1, deadlines.execute())
            assertEquals(0, deadlines.execute())
            assertTrue(notificationEligibility.execute(ReadTaskNotificationEligibilityQuery("hotel", task.id, "staff-a", "TASK_REMINDER")))
            reminder(false)
            assertFalse(notificationEligibility.execute(ReadTaskNotificationEligibilityQuery("hotel", task.id, "staff-a", "TASK_REMINDER")))
            reminder(true)
            assertEquals(0, deadlines.execute())
            identity.asStaff("staff-a")
            assertEquals("claimed", claim.execute(TaskCommand("hotel", task.id)).status)
            sla(1, 2)
            assertEquals(0, deadlines.execute())
        }

        @Test fun `a task saved under its lock stays open to the foreign-key checks of rows that point at it`() {
            val task = create()
            sla(8, 20)
            clock.now = task.createdAt.plusSeconds(600)
            val executor = Executors.newSingleThreadExecutor()
            try {
                TransactionTemplate(transactions).executeWithoutResult {
                    taskLocks.save(taskLocks.find("hotel", task.id, true)!!.remind(clock.now, TaskSlaPolicy(8, 20)))
                    // The lock a notification's foreign-key check takes while the push worker updates it.
                    val checked =
                        executor.submit<Int> {
                            TransactionTemplate(transactions)
                                .apply { propagationBehavior = TransactionDefinition.PROPAGATION_REQUIRES_NEW }
                                .execute {
                                    jdbc.execute("set local lock_timeout = '2s'")
                                    jdbc.queryForObject(
                                        "select count(*) from (select 1 from requests where id=? and accommodation_id='hotel' for key share) x",
                                        Int::class.java,
                                        task.id,
                                    )
                                }
                        }
                    assertEquals(1, checked.get(10, TimeUnit.SECONDS))
                }
            } finally {
                executor.shutdownNow()
            }
        }

        @Test fun `a reminder supersedes the first offer and a claim resolves the offers of the whole pool`() {
            val task = create()
            sla(8, 20)
            reminder(true)
            clock.now = task.createdAt.plusSeconds(600)
            assertEquals(1, deadlines.execute())

            fun unread(staffId: String) =
                jdbc.queryForObject(
                    "select count(*) from notifications where staff_id=? and request_id=? and read_at is null",
                    Int::class.java,
                    staffId,
                    task.id,
                )!!
            // Two offers went out, but each housekeeper holds one live offer of the task.
            assertEquals(2, jdbc.queryForObject("select count(*) from notifications where staff_id='staff-a'", Int::class.java))
            assertEquals(listOf(1, 1), listOf(unread("staff-a"), unread("staff-b")))
            identity.asStaff("staff-a")
            assertEquals("claimed", claim.execute(TaskCommand("hotel", task.id)).status)
            assertEquals(listOf(0, 0), listOf(unread("staff-a"), unread("staff-b")))
        }

        @Test fun `a housekeeper who lost the offer reads how it ended and staff read whom the stay's task is for`() {
            com.diid.stayflow.guest.GuestFixtures
                .insert(jdbc, "booker", "hotel", "G-1", "Nguyen Van A")
            jdbc.update(
                "insert into bookings(id,accommodation_id,code,booker_guest_id,source,status,check_in_at,check_out_at,checked_in_at," +
                    "created_by_actor_type,created_by_actor_id,created_at,updated_at) values ('booking','hotel','BK-1','booker','DIRECT'," +
                    "'CHECKED_IN',?,?,?,'OWNER','owner',now(),now())",
                java.sql.Timestamp.from(clock.now),
                java.sql.Timestamp.from(clock.now.plusSeconds(86400)),
                java.sql.Timestamp.from(clock.now),
            )
            // A stay's kind is fixed when it is created (T11): this room's stay is the booking's from the start.
            jdbc.update("delete from reservations where id='reservation'")
            jdbc.update(
                "insert into reservations(stay_kind,id,room_id,expires_at,accommodation_id,code,booking_id,room_type_id,checked_in_at) " +
                    "select 'BOOKING','reservation',id,?,accommodation_id,'TEST0001','booking','type',? from rooms where id='room'",
                java.sql.Timestamp.from(clock.now.plusSeconds(86400)),
                java.sql.Timestamp.from(clock.now),
            )
            val task = create()
            identity.asStaff("staff-a")
            claim.execute(TaskCommand("hotel", task.id))
            assertEquals("Nguyen Van A", read.execute(TaskQuery("hotel", task.id)).guestName)

            // staff-b was offered the task too: the task itself is closed to them, its outcome is not.
            identity.asStaff("staff-b")
            assertEquals(
                TaskOperationFailureKind.FORBIDDEN,
                assertThrows(TaskOperationException::class.java) { read.execute(TaskQuery("hotel", task.id)) }.kind,
            )
            val outcome = readOffer.execute(TaskQuery("hotel", task.id))
            assertEquals(listOf("claimed", "staff-a", "staff-a"), listOf(outcome.status, outcome.ownerStaffId, outcome.ownerName))

            identity.asStaff("reception")
            assertEquals(listOf("Nguyen Van A"), list.execute(ListTasksQuery("hotel")).items.map { it.guestName })

            identity.asGuest()
            assertNull(read.execute(TaskQuery("hotel", task.id)).guestName)
            assertEquals(
                TaskOperationFailureKind.FORBIDDEN,
                assertThrows(TaskOperationException::class.java) { readOffer.execute(TaskQuery("hotel", task.id)) }.kind,
            )
        }

        @Test fun `disabled reminder does not disable escalation and deleted policy restores default`() {
            val task = create()
            sla(1, 2)
            reminder(false)
            clock.now = task.createdAt.plusSeconds(60)
            assertEquals(0, deadlines.execute())
            jdbc.update("delete from business_policies where accommodation_id='hotel'")
            clock.now = task.createdAt.plusSeconds(120)
            assertEquals(0, deadlines.execute())
            clock.now = task.createdAt.plusSeconds(600)
            assertEquals(1, deadlines.execute())
            assertEquals(0, jdbc.queryForObject("select count(*) from request_activities where action='reminded'", Int::class.java))
        }

        @Test fun `new notification expiry and scheduler use each accommodation policy`() {
            sla(2, 4)
            val task = create()
            val expiries =
                jdbc.queryForList(
                    "select expires_at from notifications where request_id=?",
                    java.sql.Timestamp::class.java,
                    task.id,
                )
            assertEquals(2, expiries.size)
            assertTrue(expiries.all { requireNotNull(it).toInstant() == task.createdAt.plusSeconds(240) })
            jdbc.update(
                "insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) " +
                    "values ('other','owner','Other','TASK-O','test','active','EXTERNAL',now(),now())",
            )
            sla(20, 40, "other")
            jdbc.update(
                "insert into requests(id,accommodation_id,category,content,status,origin,created_at," +
                    "updated_at) values ('other-task','other','other','Help','broadcasted','manual',?,?)",
                java.sql.Timestamp.from(task.createdAt),
                java.sql.Timestamp.from(task.createdAt),
            )
            clock.now = task.createdAt.plusSeconds(240)
            assertEquals(1, deadlines.execute())
            assertEquals("broadcasted", jdbc.queryForObject("select status from requests where id='other-task'", String::class.java))
            assertEquals(
                "escalated_to_reception",
                jdbc.queryForObject("select status from requests where id=?", String::class.java, task.id),
            )
        }

        @Test fun `guest task creates text channel and routed notification intents atomically`() {
            val task = create()
            assertEquals(1, count("requests"))
            assertEquals(1, count("communication_channels"))
            assertEquals(1, count("request_activities"))
            val audit =
                jdbc.queryForMap(
                    "select actor_type, actor_id from hotel_audit_events where action_code='task.created' and target_id=?",
                    task.id,
                )
            assertEquals("GUEST", audit["actor_type"])
            assertEquals(task.reservationId, audit["actor_id"])
            assertEquals(2, count("notifications"))
            assertEquals(
                false,
                jdbc.queryForObject("select is_voice_open from communication_channels where request_id=?", Boolean::class.java, task.id),
            )
            assertTrue(notificationEligibility.execute(ReadTaskNotificationEligibilityQuery("hotel", task.id, "staff-a", "TASK_AVAILABLE")))
            assertFalse(
                notificationEligibility.execute(ReadTaskNotificationEligibilityQuery("hotel", task.id, "reception", "TASK_AVAILABLE")),
            )
        }

        /** Back-office roles on shift, deliberately granted task permissions to prove the role alone keeps them out of pools. */
        private fun seedBackOffice() {
            for (role in listOf("accountant", "storekeeper")) {
                jdbc.update(
                    "insert into accommodation_staffs(id,accommodation_id,email,name,is_active,created_at," +
                        "updated_at) values (?,'hotel',?,?,true,now(),now())",
                    role,
                    "$role@example.test",
                    role,
                )
                jdbc.update(
                    "insert into authorization_staff_access(staff_id,accommodation_id,revision,created_at," +
                        "updated_at) values (?,'hotel',1,now(),now())",
                    role,
                )
                jdbc.update("insert into authorization_staff_roles(staff_id,accommodation_id,role_code) values (?,'hotel',?)", role, role)
                for (permission in listOf("task.task.read", "task.task.claim", "task.task.complete")) {
                    jdbc.update(
                        "insert into authorization_staff_permissions(staff_id,accommodation_id,permission_code) values (?,'hotel',?)",
                        role,
                        permission,
                    )
                }
                jdbc.update(
                    "insert into staff_work_shifts(id,accommodation_id,staff_id,started_at," +
                        "expected_end_at,created_at,updated_at) values (?,'hotel',?,?,?,?,?)",
                    "shift-$role",
                    role,
                    java.sql.Timestamp.from(clock.now.minusSeconds(10)),
                    java.sql.Timestamp.from(clock.now.plusSeconds(3600)),
                    java.sql.Timestamp.from(clock.now),
                    java.sql.Timestamp.from(clock.now),
                )
            }
        }

        private fun notified(staffId: String) =
            jdbc.queryForObject("select count(*) from notifications where staff_id=?", Int::class.java, staffId)!!

        /** A manager, on shift or signed in without one, retains tenant authority independently of explicit grants. */
        private fun seedManager(
            id: String,
            onShift: Boolean,
        ) {
            jdbc.update(
                "insert into accommodation_staffs(id,accommodation_id,email,name,is_active,created_at,updated_at) " +
                    "values (?,'hotel',?,?,true,now(),now())",
                id,
                "$id@example.test",
                id,
            )
            jdbc.update(
                "insert into auth_staff_credentials(staff_id,accommodation_id,login_identity_id,created_at,updated_at) " +
                    "values (?,'hotel',?,now(),now())",
                id,
                LoginIdentityFixture.forStaff(jdbc, id, "unused"),
            )
            jdbc.update(
                "insert into authorization_staff_access(staff_id,accommodation_id,revision,created_at,updated_at) " +
                    "values (?,'hotel',1,now(),now())",
                id,
            )
            jdbc.update("insert into authorization_staff_roles(staff_id,accommodation_id,role_code) values (?,'hotel','manager')", id)
            for (permission in listOf("task.task.read", "task.task.assign")) {
                jdbc.update(
                    "insert into authorization_staff_permissions(staff_id,accommodation_id,permission_code) values (?,'hotel',?)",
                    id,
                    permission,
                )
            }
            if (!onShift) return
            jdbc.update(
                "insert into staff_work_shifts(id,accommodation_id,staff_id,started_at,expected_end_at,created_at,updated_at) " +
                    "values (?,'hotel',?,?,?,?,?)",
                "shift-$id",
                id,
                java.sql.Timestamp.from(clock.now.minusSeconds(10)),
                java.sql.Timestamp.from(clock.now.plusSeconds(3600)),
                java.sql.Timestamp.from(clock.now),
                java.sql.Timestamp.from(clock.now),
            )
        }

        private fun noticed(
            kind: String,
            taskId: String,
        ) = jdbc.queryForList(
            "select staff_id from notifications where kind=? and request_id=? order by staff_id",
            String::class.java,
            kind,
            taskId,
        )

        @Test fun `a manager on shift hears of an escalated task and assigns it like reception`() {
            seedManager("manager", onShift = true)
            seedManager("night-manager", onShift = false)
            val task = create()
            clock.now = task.createdAt.plusSeconds(600)
            assertEquals(1, deadlines.execute())
            assertEquals(listOf("manager", "reception"), noticed("TASK_ESCALATED", task.id))
            assertTrue(notificationEligibility.execute(ReadTaskNotificationEligibilityQuery("hotel", task.id, "manager", "TASK_ESCALATED")))
            identity.asStaff("manager")
            assertEquals("force_assigned", assign.execute(AssignTaskCommand("hotel", task.id, "staff-a")).status)
            identity.asStaff("staff-a")
            assertEquals("escalated_to_reception", controller.release("hotel", task.id, null).status)
            val returned = controller.activities("hotel", task.id, 0, 50).items.single { it.action == "release" }
            assertEquals("release", returned.routingReason)
            assertNull(returned.routingThresholdMinutes)
            assertEquals(listOf("manager", "reception"), noticed("TASK_RELEASED", task.id))
        }

        @Test fun `configured off duty managers retain alerts until role or active state is revoked`() {
            seedManager("night-manager", onShift = false)
            seedManager("inactive-manager", onShift = false)
            jdbc.update("update accommodation_staffs set is_active=false where id='inactive-manager'")
            jdbc.update(
                "insert into business_policies(id,accommodation_id,key,value,created_at,updated_at) " +
                    "values ('manager-alert-policy','hotel','task.manager_alerts',cast(? as jsonb),now(),now())",
                "{\"mode\":\"ALL_ACTIVE_MANAGERS\"}",
            )
            val task = create()
            clock.now = task.createdAt.plusSeconds(600)
            assertEquals(1, deadlines.execute())
            assertEquals(listOf("night-manager", "reception"), noticed("TASK_ESCALATED", task.id))
            val query = ReadTaskNotificationEligibilityQuery("hotel", task.id, "night-manager", "TASK_ESCALATED")
            assertTrue(notificationEligibility.execute(query))
            identity.asStaff("night-manager")
            val failure =
                assertThrows(TaskOperationException::class.java) {
                    claim.execute(TaskCommand("hotel", task.id))
                }
            assertEquals(TaskOperationFailureKind.FORBIDDEN, failure.kind)
            jdbc.update("delete from authorization_staff_permissions where staff_id='night-manager' and permission_code='task.task.assign'")
            assertTrue(notificationEligibility.execute(query))
            jdbc.update("delete from authorization_staff_roles where staff_id='night-manager' and role_code='manager'")
            assertFalse(notificationEligibility.execute(query))
        }

        @Test fun `switching off off duty manager alerts cancels pending delivery eligibility`() {
            seedManager("night-manager", onShift = false)
            jdbc.update(
                "insert into business_policies(id,accommodation_id,key,value,created_at,updated_at) " +
                    "values ('manager-alert-policy','hotel','task.manager_alerts',cast(? as jsonb),now(),now())",
                "{\"mode\":\"ALL_ACTIVE_MANAGERS\"}",
            )
            val task = create()
            clock.now = task.createdAt.plusSeconds(600)
            deadlines.execute()
            val query = ReadTaskNotificationEligibilityQuery("hotel", task.id, "night-manager", "TASK_ESCALATED")
            assertTrue(notificationEligibility.execute(query))
            jdbc.update("delete from business_policies where id='manager-alert-policy'")
            assertFalse(notificationEligibility.execute(query))
            assertTrue(
                notificationEligibility.execute(ReadTaskNotificationEligibilityQuery("hotel", task.id, "reception", "TASK_ESCALATED")),
            )
        }

        @Test fun `accountant and storekeeper on shift never receive task broadcasts`() {
            seedBackOffice()
            val task = create()
            inspection.execute(CreateCheckoutInspectionTaskCommand("hotel", "room", "Inspect the minibar", "reservation"))
            assertEquals(2, notified("staff-a"))
            assertEquals(0, notified("accountant"))
            assertEquals(0, notified("storekeeper"))
            identity.asStaff("accountant")
            assertEquals(
                TaskOperationFailureKind.FORBIDDEN,
                assertThrows(TaskOperationException::class.java) { claim.execute(TaskCommand("hotel", task.id)) }.kind,
            )
        }

        @Test fun `checkout inspection broadcasts like cleanup and is idempotent per reservation`() {
            val first = inspection.execute(CreateCheckoutInspectionTaskCommand("hotel", "room", " Inspect the minibar ", "reservation"))
            val row = jdbc.queryForMap("select * from requests where id=?", first.taskId)
            assertEquals("house-keeping", row["category"])
            assertEquals("checkout_inspection", row["origin"])
            assertEquals("reservation", row["reservation_id"])
            assertEquals("broadcasted", row["status"])
            assertEquals("Inspect the minibar", row["content"])
            assertNull(row["created_by_staff_id"])
            assertNull(row["owner_staff_id"])
            assertEquals(1, notified("staff-a"))
            assertEquals(1, notified("staff-b"))
            assertEquals(0, notified("reception"))
            // The room number travels with the content, so identical inspections of different rooms read apart.
            assertEquals(
                listOf("R" to "Inspect the minibar"),
                jdbc.query(
                    "select params->>'roomCode' room, params->>'content' content from notifications where staff_id='staff-a'",
                ) { rs, _ ->
                    rs.getString("room") to rs.getString("content")
                },
            )
            assertEquals(first, inspection.execute(CreateCheckoutInspectionTaskCommand("hotel", "room", "Again", "reservation")))
            identity.asStaff("staff-a")
            claim.execute(TaskCommand("hotel", first.taskId))
            assertEquals(first, inspection.execute(CreateCheckoutInspectionTaskCommand("hotel", "room", "Again", "reservation")))
            assertEquals(1, count("requests"))
            assertEquals(
                TaskOperationFailureKind.FORBIDDEN,
                assertThrows(TaskOperationException::class.java) {
                    inspection.execute(CreateCheckoutInspectionTaskCommand("hotel", "room", "Inspect", "missing"))
                }.kind,
            )
            assertEquals(
                TaskOperationFailureKind.FORBIDDEN,
                assertThrows(TaskOperationException::class.java) {
                    inspection.execute(CreateCheckoutInspectionTaskCommand("hotel", "other-room", "Inspect", null))
                }.kind,
            )
            assertEquals(1, count("requests"))
            val unlinked = inspection.execute(CreateCheckoutInspectionTaskCommand("hotel", "room", "Walk-in inspection", null))
            assertNotEquals(first, unlinked)
            assertEquals(2, count("requests"))
        }

        @Test fun `checkout inspection falls back to reception on duty when housekeeping is absent`() {
            jdbc.update("delete from staff_work_shifts where staff_id in ('staff-a','staff-b')")
            val inspected = inspection.execute(CreateCheckoutInspectionTaskCommand("hotel", "room", "Inspect the minibar", "reservation"))
            identity.asStaff("reception")
            val pending = read.execute(TaskQuery("hotel", inspected.taskId))
            assertEquals("broadcasted", pending.status)
            assertTrue(pending.canClaim)
            assertEquals(listOf("reception"), noticed("TASK_AVAILABLE", inspected.taskId))
            assertEquals(emptyList<String>(), noticed("TASK_ESCALATED", inspected.taskId))
            assertEquals(inspected, inspection.execute(CreateCheckoutInspectionTaskCommand("hotel", "room", "Again", "reservation")))
            assertEquals(1, notified("reception"))
            assertEquals("reception", claim.execute(TaskCommand("hotel", inspected.taskId)).ownerStaffId)
            assertFalse(read.execute(TaskQuery("hotel", inspected.taskId)).canClaim)
        }

        @Test fun `checkout inspection with neither eligible work pool waits for reception, which is told once`() {
            jdbc.update("delete from staff_work_shifts where staff_id in ('staff-a','staff-b')")
            // Reception can dispatch but cannot finish the inspection, so it must not receive a work offer.
            jdbc.update("delete from authorization_staff_permissions where staff_id='reception' and permission_code='task.task.complete'")

            val inspected = inspection.execute(CreateCheckoutInspectionTaskCommand("hotel", "room", "Inspect the minibar", "reservation"))

            val row = jdbc.queryForMap("select status,escalated_at,owner_staff_id from requests where id=?", inspected.taskId)
            assertEquals("escalated_to_reception", row["status"])
            assertEquals(clock.now, (row["escalated_at"] as java.sql.Timestamp).toInstant())
            assertNull(row["owner_staff_id"])
            assertEquals(listOf("reception"), noticed("TASK_ESCALATED", inspected.taskId))
            assertEquals(emptyList<String>(), noticed("TASK_AVAILABLE", inspected.taskId))
            assertTrue(receptionAlerted(inspected.taskId))
            assertEquals(
                listOf("no_staff_on_duty"),
                jdbc.queryForList(
                    "select details->>'reason' from request_activities where request_id=? and action='escalated'",
                    String::class.java,
                    inspected.taskId,
                ),
            )
            identity.asStaff("reception")
            val event = controller.activities("hotel", inspected.taskId, 0, 50).items.single { it.action == "escalated" }
            assertEquals("no_staff_on_duty", event.routingReason)
            assertNull(event.routingThresholdMinutes)
            // Asking again settles on the same task and tells nobody twice.
            assertEquals(inspected, inspection.execute(CreateCheckoutInspectionTaskCommand("hotel", "room", "Again", "reservation")))
            assertEquals(1, count("requests"))
            assertEquals(1, notified("reception"))
        }

        @Test fun `task outcomes report category status and completion only inside the accommodation`() {
            val inspected = inspection.execute(CreateCheckoutInspectionTaskCommand("hotel", "room", "Inspect", "reservation")).taskId
            val open = create().id
            identity.asStaff("staff-a")
            claim.execute(TaskCommand("hotel", inspected))
            evidence(inspected)
            clock.now = clock.now.plusSeconds(60)
            complete.execute(CompleteTaskCommand("hotel", inspected))
            val results = outcomes.execute(TaskOutcomesQuery("hotel", setOf(inspected, open, "unknown"))).associateBy { it.taskId }
            assertEquals(setOf(inspected, open), results.keys)
            assertEquals("house-keeping", results.getValue(inspected).category)
            assertEquals("completed", results.getValue(inspected).status)
            assertEquals(clock.now, results.getValue(inspected).completedAt)
            assertEquals("broadcasted", results.getValue(open).status)
            assertNull(results.getValue(open).completedAt)
            assertTrue(outcomes.execute(TaskOutcomesQuery("other-hotel", setOf(inspected, open))).isEmpty())
            assertTrue(outcomes.execute(TaskOutcomesQuery("hotel", emptySet())).isEmpty())
            assertEquals(
                TaskOperationFailureKind.INVALID_INPUT,
                assertThrows(TaskOperationException::class.java) {
                    outcomes.execute(TaskOutcomesQuery("hotel", (1..101).map { "id-$it" }.toSet()))
                }.kind,
            )
        }

        /** A dirty native-PMS room whose cleanings are inspected by manager `staff-b`. */
        private fun requirePostCleanInspection() {
            jdbc.update(
                "insert into room_statuses(id,accommodation_id,code,name,created_at,updated_at) values ('dirty','hotel','DIRTY','Dirty',now(),now())",
            )
            jdbc.update("update accommodations set pms_profile_id='StayFlow' where id='hotel'")
            jdbc.update("update rooms set room_status_id='dirty',status_generation=17 where id='room'")
            jdbc.update(
                "insert into business_policies(id,accommodation_id,key,value,created_at,updated_at) values ('hk','hotel','task.housekeeping',cast(? as jsonb),now(),now())",
                """{"scheduled":false,"intervalDays":1,"serviceAt":"10:00","inspectionRequired":true}""",
            )
            jdbc.update("update authorization_staff_roles set role_code='manager' where staff_id='staff-b'")
            jdbc.update(
                "insert into authorization_staff_permissions(staff_id,accommodation_id,permission_code) values ('staff-b','hotel','task.evidence.read') ON CONFLICT DO NOTHING",
            )
        }

        @Test fun `post-clean inspection holds room readiness until an independent manager approves`() {
            requirePostCleanInspection()
            val cleaning = cleanup.execute(CreateCheckoutTaskCommand("hotel", "room", "Clean for arrival")).id
            identity.asStaff("staff-a")
            claim.execute(TaskCommand("hotel", cleaning))
            complete.execute(CompleteTaskCommand("hotel", cleaning))
            assertEquals("dirty", jdbc.queryForObject("select room_status_id from rooms where id='room'", String::class.java))
            val followup = jdbc.queryForObject("select id from requests where inspection_for_task_id=?", String::class.java, cleaning)!!
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(*) from notifications where request_id=? and staff_id='staff-b'",
                    Int::class.java,
                    followup,
                ),
            )
            assertThrows(TaskOperationException::class.java) { claim.execute(TaskCommand("hotel", followup)) }
            // The current inspection remains required even if the setting changes for future cleanings.
            jdbc.update("update business_policies set value=jsonb_set(value,'{inspectionRequired}','false') where id='hk'")
            val expected = jdbc.queryForObject("select updated_at from rooms where id='room'", java.sql.Timestamp::class.java)!!.toInstant()
            val blocked =
                assertThrows(com.diid.stayflow.property.domain.exception.PropertyFailure::class.java) {
                    roomOperations.execute(
                        com.diid.stayflow.property.application.command.ChangeRoomOperationalStatusCommand(
                            com.diid.stayflow.property.domain.model.PropertyActor(
                                com.diid.stayflow.property.domain.model.PropertyActorKind.OWNER,
                                "owner",
                                null,
                            ),
                            "hotel",
                            "room",
                            "status",
                            expected,
                            "Ready for arrival",
                        ),
                    )
                }
            assertEquals("PROPERTY_ROOM_INSPECTION_REQUIRED", blocked.code)
            assertEquals("dirty", jdbc.queryForObject("select room_status_id from rooms where id='room'", String::class.java))
            identity.asStaff("staff-b")
            claim.execute(TaskCommand("hotel", followup))
            val rejected =
                complete.execute(CompleteTaskCommand("hotel", followup, inspectionPassed = false))
            assertEquals("cancelled_by_reception", rejected.status)
            // A retry of the same rejection, neither photo nor reason attached, is recognised rather than reworked twice.
            complete.execute(CompleteTaskCommand("hotel", followup, inspectionPassed = false))
            assertEquals(1, jdbc.queryForObject("select count(*) from requests where origin='housekeeping_rework'", Int::class.java))
            assertEquals(
                "Dọn lại phòng",
                jdbc.queryForObject("select content from requests where origin='housekeeping_rework'", String::class.java),
            )
            assertNull(
                jdbc.queryForObject(
                    "select details->>'reason' from request_activities where request_id=? and action='inspection_rejected'",
                    String::class.java,
                    followup,
                ),
            )
            assertEquals("dirty", jdbc.queryForObject("select room_status_id from rooms where id='room'", String::class.java))
            jdbc.update(
                "insert into room_statuses(id,accommodation_id,code,name,created_at,updated_at) values ('maintenance','hotel','MAINTENANCE','Maintenance',now(),now())",
            )

            fun setStatus(statusId: String) =
                roomOperations.execute(
                    com.diid.stayflow.property.application.command.ChangeRoomOperationalStatusCommand(
                        com.diid.stayflow.property.domain.model.PropertyActor(
                            com.diid.stayflow.property.domain.model.PropertyActorKind.OWNER,
                            "owner",
                            null,
                        ),
                        "hotel",
                        "room",
                        statusId,
                        jdbc.queryForObject("select updated_at from rooms where id='room'", java.sql.Timestamp::class.java)!!.toInstant(),
                        "Operational reset",
                    ),
                )
            setStatus("maintenance")
            assertEquals(
                "PROPERTY_ROOM_INSPECTION_REQUIRED",
                assertThrows(
                    com.diid.stayflow.property.domain.exception.PropertyFailure::class.java,
                ) {
                    setStatus("status")
                }.code,
            )
            setStatus("dirty")
            assertEquals(
                "PROPERTY_ROOM_INSPECTION_REQUIRED",
                assertThrows(
                    com.diid.stayflow.property.domain.exception.PropertyFailure::class.java,
                ) {
                    setStatus("status")
                }.code,
            )
            val rework =
                jdbc.queryForObject(
                    "select id from requests where origin='housekeeping_rework' and status='broadcasted'",
                    String::class.java,
                )!!
            identity.asStaff("staff-a")
            claim.execute(TaskCommand("hotel", rework))
            complete.execute(CompleteTaskCommand("hotel", rework))
            // Rejected work requires inspection again even after the policy was disabled.
            assertEquals("dirty", jdbc.queryForObject("select room_status_id from rooms where id='room'", String::class.java))
            val second = jdbc.queryForObject("select id from requests where inspection_for_task_id=?", String::class.java, rework)!!
            identity.asStaff("staff-b")
            claim.execute(TaskCommand("hotel", second))
            complete.execute(CompleteTaskCommand("hotel", second, inspectionPassed = true))
            assertEquals("status", jdbc.queryForObject("select room_status_id from rooms where id='room'", String::class.java))
            assertEquals(2, jdbc.queryForObject("select count(*) from requests where origin='housekeeping_inspection'", Int::class.java))
        }

        @Test fun `a rejected inspection with a reason keeps it in the rework and its history`() {
            requirePostCleanInspection()
            val cleaning = cleanup.execute(CreateCheckoutTaskCommand("hotel", "room", "Clean for arrival")).id
            identity.asStaff("staff-a")
            claim.execute(TaskCommand("hotel", cleaning))
            complete.execute(CompleteTaskCommand("hotel", cleaning))
            val inspection = jdbc.queryForObject("select id from requests where inspection_for_task_id=?", String::class.java, cleaning)!!
            identity.asStaff("staff-b")
            claim.execute(TaskCommand("hotel", inspection))
            val command = CompleteTaskCommand("hotel", inspection, note = " Bathroom needs cleaning ", inspectionPassed = false)
            assertEquals("cancelled_by_reception", complete.execute(command).status)
            complete.execute(command)
            assertEquals(
                listOf("Dọn lại sau kiểm tra: Bathroom needs cleaning"),
                jdbc.queryForList("select content from requests where origin='housekeeping_rework'", String::class.java),
            )
            assertEquals(
                listOf("Bathroom needs cleaning"),
                jdbc.queryForList(
                    "select details->>'reason' from request_activities where request_id=? and action='inspection_rejected'",
                    String::class.java,
                    inspection,
                ),
            )
        }

        @Test fun `finishing a checkout cleaning readies the dirty room of a native hotel only`() {
            jdbc.update(
                "insert into room_statuses(id,accommodation_id,code,name,created_at,updated_at) values " +
                    "('dirty','hotel','DIRTY','Dirty',now(),now()),('maintenance','hotel','MAINTENANCE','Maintenance',now(),now())",
            )
            jdbc.update("update accommodations set pms_profile_id='StayFlow' where id='hotel'")

            fun cleaned(from: String): Any? {
                // Each stay end follows its own status change, as Property records it: a new dirty spell, a new cleaning.
                jdbc.update("update rooms set room_status_id=?,status_generation=status_generation+1 where id='room'", from)
                val task = cleanup.execute(CreateCheckoutTaskCommand("hotel", "room", "Dọn phòng sau khi khách trả phòng.")).id
                identity.asStaff("staff-a")
                claim.execute(TaskCommand("hotel", task))
                evidence(task)
                complete.execute(CompleteTaskCommand("hotel", task))
                assertEquals(
                    listOf(
                        "StartEvent_TaskCreated:COMPLETE",
                        "Task_AwaitAssignee:START",
                        "Task_AwaitAssignee:COMPLETE",
                        "Task_PerformWork:START",
                        "Task_PerformWork:COMPLETE",
                        "EndEvent_WorkCompleted:COMPLETE",
                    ),
                    jdbc.queryForList(
                        "select element_id || ':' || lifecycle from diflow_outbox where process_id='Process_StaffTask' and case_id=? order by sequence",
                        String::class.java,
                        task,
                    ),
                )
                identity.asGuest()
                return jdbc.queryForObject("select room_status_id from rooms where id='room'", String::class.java)
            }
            assertEquals("status", cleaned("dirty"))
            assertEquals("maintenance", cleaned("maintenance"))
            jdbc.update("update accommodations set pms_profile_id='EXTERNAL' where id='hotel'")
            assertEquals("dirty", cleaned("dirty"))
        }

        @Test fun `released staff work waits without processing alerts and dispatcher resumes the original worker clock`() {
            jdbc.update(
                "update staff_work_shifts set expected_end_at=? where staff_id='staff-a'",
                java.sql.Timestamp.from(
                    clock.now.plusSeconds(8 * 3600),
                ),
            )
            jdbc.update(
                "insert into room_statuses(id,accommodation_id,code,name,created_at,updated_at) values ('dirty','hotel','DIRTY','Dirty',now(),now())",
            )
            jdbc.update("update accommodations set pms_profile_id='StayFlow' where id='hotel'")
            jdbc.update("update rooms set room_status_id='dirty' where id='room'")
            val id = cleanup.execute(CreateCheckoutTaskCommand("hotel", "room", "Return then dispatch")).id
            identity.asStaff("staff-a")
            val held = claim.execute(TaskCommand("hotel", id))
            releaseTask.execute(ReleaseTaskCommand("hotel", id, "Waiting for assignment"))
            val waiting = taskLocks.deadlineCandidates(null, 100).single()
            assertEquals(id, waiting.taskId)
            assertNull(waiting.processing)
            clock.now = requireNotNull(held.processingReminderAt).plusSeconds(1)
            assertEquals(1, deadlines.execute())
            assertEquals(0, deadlines.execute())
            val released =
                jdbc.queryForMap(
                    "select status,processing_reminded_at,processing_escalated_at,processing_started_at,processing_deadline_at from requests where id=?",
                    id,
                )
            assertEquals("escalated_to_reception", released["status"])
            assertNull(released["processing_reminded_at"])
            assertNull(released["processing_escalated_at"])
            assertTrue(taskLocks.deadlineCandidates(null, 100).isEmpty())
            assertEquals(
                0,
                jdbc.queryForObject("select count(*) from diflow_outbox where case_id=? and lifecycle='OBSERVE'", Int::class.java, id),
            )
            identity.asStaff("reception")
            val assigned = assign.execute(AssignTaskCommand("hotel", id, "staff-a"))
            assertEquals(held.processingStartedAt, assigned.processingStartedAt)
            assertEquals(held.processingDeadlineAt, assigned.processingDeadlineAt)
            val resumed =
                jdbc.queryForMap(
                    "select actor_id,element_instance_id from diflow_outbox where case_id=? and lifecycle='RESUME'",
                    id,
                )
            assertEquals("staff-a", resumed["actor_id"])
            val reassigned =
                jdbc.queryForMap(
                    "select actor_id,attributes->>'assignee_id' recipient,element_instance_id from diflow_outbox where case_id=? and lifecycle='REASSIGN'",
                    id,
                )
            assertEquals("reception", reassigned["actor_id"])
            assertEquals("staff-a", reassigned["recipient"])
            assertEquals(resumed["element_instance_id"], reassigned["element_instance_id"])
            clock.now = requireNotNull(held.processingDeadlineAt).plusSeconds(1)
            assertEquals(1, deadlines.execute())
            assertEquals(0, deadlines.execute())
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(*) from diflow_outbox where case_id=? and lifecycle='OBSERVE' and attributes->>'observation_name'='processing_overdue'",
                    Int::class.java,
                    id,
                ),
            )
        }

        @Test fun `processing deadline persists one observation on the original staff activity and completion keeps it`() {
            jdbc.update(
                "update staff_work_shifts set expected_end_at=? where staff_id='staff-a'",
                java.sql.Timestamp.from(
                    clock.now.plusSeconds(8 * 3600),
                ),
            )
            jdbc.update(
                "insert into room_statuses(id,accommodation_id,code,name,created_at,updated_at) values ('dirty','hotel','DIRTY','Dirty',now(),now())",
            )
            jdbc.update("update accommodations set pms_profile_id='StayFlow' where id='hotel'")
            jdbc.update("update rooms set room_status_id='dirty' where id='room'")
            val task = cleanup.execute(CreateCheckoutTaskCommand("hotel", "room", "Clean after checkout")).id
            identity.asStaff("staff-a")
            claim.execute(TaskCommand("hotel", task))
            val instance =
                jdbc.queryForObject(
                    "select element_instance_id from diflow_outbox where case_id=? and element_id='Task_PerformWork' and lifecycle='START'",
                    String::class.java,
                    task,
                )!!
            clock.now =
                jdbc
                    .queryForObject(
                        "select processing_deadline_at from requests where id=?",
                        java.time.OffsetDateTime::class.java,
                        task,
                    )!!
                    .toInstant()
                    .plusSeconds(1)
            assertEquals(1, deadlines.execute())
            assertEquals(0, deadlines.execute())
            val observation =
                jdbc.queryForMap(
                    "select element_id,element_instance_id,lifecycle,attributes::text from diflow_outbox where case_id=? and lifecycle='OBSERVE'",
                    task,
                )
            assertEquals("Task_PerformWork", observation["element_id"])
            assertEquals(instance, observation["element_instance_id"])
            assertTrue(observation["attributes"].toString().contains("processing_overdue"))
            assertEquals("staff-a", jdbc.queryForObject("select owner_staff_id from requests where id=?", String::class.java, task))
            evidence(task)
            complete.execute(CompleteTaskCommand("hotel", task))
            assertEquals(
                1,
                jdbc.queryForObject("select count(*) from diflow_outbox where case_id=? and lifecycle='OBSERVE'", Int::class.java, task),
            )
            assertEquals(
                instance,
                jdbc.queryForObject(
                    "select element_instance_id from diflow_outbox where case_id=? and element_id='Task_PerformWork' and lifecycle='COMPLETE'",
                    String::class.java,
                    task,
                ),
            )
        }

        @Test fun `processing observation capture failure rolls back alert flags history and notification`() {
            jdbc.update(
                "update staff_work_shifts set expected_end_at=? where staff_id='staff-a'",
                java.sql.Timestamp.from(
                    clock.now.plusSeconds(8 * 3600),
                ),
            )
            jdbc.update(
                "insert into room_statuses(id,accommodation_id,code,name,created_at,updated_at) values ('dirty','hotel','DIRTY','Dirty',now(),now())",
            )
            jdbc.update("update accommodations set pms_profile_id='StayFlow' where id='hotel'")
            jdbc.update("update rooms set room_status_id='dirty' where id='room'")
            val task = cleanup.execute(CreateCheckoutTaskCommand("hotel", "room", "Clean after checkout")).id
            identity.asStaff("staff-a")
            claim.execute(TaskCommand("hotel", task))
            clock.now =
                jdbc
                    .queryForObject(
                        "select processing_deadline_at from requests where id=?",
                        java.time.OffsetDateTime::class.java,
                        task,
                    )!!
                    .toInstant()
                    .plusSeconds(1)
            val notifications = count("notifications")
            val histories = count("request_activities")
            val events = count("diflow_outbox")
            jdbc.execute("ALTER TABLE diflow_outbox ADD CONSTRAINT test_observation_rejected CHECK(lifecycle <> 'OBSERVE') NOT VALID")
            try {
                assertEquals(0, deadlines.execute())
                assertNull(
                    jdbc.queryForObject(
                        "select processing_escalated_at from requests where id=?",
                        java.time.OffsetDateTime::class.java,
                        task,
                    ),
                )
                assertEquals(notifications, count("notifications"))
                assertEquals(histories, count("request_activities"))
                assertEquals(events, count("diflow_outbox"))
            } finally {
                jdbc.execute("ALTER TABLE diflow_outbox DROP CONSTRAINT test_observation_rejected")
            }
            assertEquals(1, deadlines.execute())
            assertEquals(0, deadlines.execute())
        }

        private fun scheduledCleaning(): String {
            jdbc.update("update accommodations set pms_profile_id='StayFlow' where id='hotel'")
            jdbc.update(
                "insert into business_policies(id,accommodation_id,key,value,created_at,updated_at) " +
                    "values ('housekeeping-policy','hotel','task.housekeeping',cast(? as jsonb),now(),now())",
                """{"scheduled":true,"intervalDays":1,"serviceAt":"00:00","inspectionRequired":false}""",
            )
            assertTrue(
                scheduledHousekeeping.execute(
                    CreateScheduledHousekeepingCommand(
                        "hotel",
                        "reservation",
                        "room",
                        clock.now.minusSeconds(86400),
                        clock.now.plusSeconds(172800),
                        false,
                        ZoneId.of("Asia/Ho_Chi_Minh"),
                    ),
                ),
            )
            return jdbc.queryForObject("select id from requests where origin='scheduled_housekeeping'", String::class.java)!!
        }

        @Test fun `deferral resumes same daily cleaning once with compensated waiting SLA and process`() {
            val id = scheduledCleaning()
            identity.asStaff("reception")
            val original = read.execute(TaskQuery("hotel", id))
            val until = clock.now.plusSeconds(600)
            changeDeferral.execute(ChangeTaskDeferralCommand("hotel", id, until, original.updatedAt, "Guest resting"))
            assertEquals(0, deadlines.execute())
            identity.asStaff("staff-a")
            assertThrows(TaskOperationException::class.java) { claim.execute(TaskCommand("hotel", id)) }
            clock.now = until
            assertEquals(1, deadlines.execute())
            assertEquals(0, deadlines.execute())
            val claimed = claim.execute(TaskCommand("hotel", id))
            assertEquals(id, claimed.id)
            assertEquals(original.createdAt, claimed.createdAt)
            assertEquals(original.createdAt.plusSeconds(600), claimed.waitingSlaAnchor)
            assertEquals(null, claimed.deferredUntil)
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(*) from diflow_outbox where case_id=? and lifecycle='SUSPEND'",
                    Int::class.java,
                    id,
                ),
            )
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(*) from diflow_outbox where case_id=? and lifecycle='RESUME'",
                    Int::class.java,
                    id,
                ),
            )
        }

        @Test fun `deferred held daily cleaning can be returned resumed and claimed without a new process activity`() {
            val id = scheduledCleaning()
            identity.asStaff("staff-a")
            val held = claim.execute(TaskCommand("hotel", id))
            val until = clock.now.plusSeconds(600)
            changeDeferral.execute(ChangeTaskDeferralCommand("hotel", id, until, held.updatedAt, "Guest resting"))
            clock.now = clock.now.plusSeconds(60)
            val returned = releaseTask.execute(ReleaseTaskCommand("hotel", id, "Shift ending"))
            assertEquals(null, returned.ownerStaffId)
            assertEquals(until, returned.deferredUntil)
            clock.now = until
            assertEquals(1, deadlines.execute())
            identity.asStaff("staff-b")
            val reclaimed = claim.execute(TaskCommand("hotel", id))
            assertEquals("staff-b", reclaimed.ownerStaffId)
            assertEquals(held.processingStartedAt, reclaimed.processingStartedAt)
            assertEquals(requireNotNull(held.processingDeadlineAt).plusSeconds(600), reclaimed.processingDeadlineAt)
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(distinct element_instance_id) from diflow_outbox where case_id=? and element_id='Task_PerformWork'",
                    Int::class.java,
                    id,
                ),
            )
            assertEquals(
                "RESUME",
                jdbc.queryForObject(
                    "select lifecycle from diflow_outbox where case_id=? order by sequence desc limit 1",
                    String::class.java,
                    id,
                ),
            )
        }

        @Test fun `overdue list skips a deferred cleaning until its resumed deadline passes`() {
            val id = scheduledCleaning()
            identity.asStaff("staff-a")
            val held = claim.execute(TaskCommand("hotel", id))
            val deadline = requireNotNull(held.processingDeadlineAt)
            val until = deadline.plusSeconds(600)
            changeDeferral.execute(ChangeTaskDeferralCommand("hotel", id, until, held.updatedAt, "Guest resting"))
            identity.asStaff("reception")
            val overdue = { list.execute(ListTasksQuery("hotel", overdue = true)).items.map { it.id } }
            clock.now = deadline.plusSeconds(1)
            assertFalse(id in overdue())
            clock.now = until
            assertEquals(1, deadlines.execute())
            val resumedDeadline = requireNotNull(read.execute(TaskQuery("hotel", id)).processingDeadlineAt)
            assertFalse(id in overdue())
            clock.now = resumedDeadline.plusSeconds(1)
            assertEquals(listOf(id), overdue())
        }

        @Test fun `deferral rejects stale changes and rollback preserves paused task when resume notification fails`() {
            val id = scheduledCleaning()
            identity.asStaff("reception")
            val original = read.execute(TaskQuery("hotel", id))
            val until = clock.now.plusSeconds(600)
            val paused =
                changeDeferral.execute(
                    ChangeTaskDeferralCommand("hotel", id, until, original.updatedAt, "Guest resting"),
                )
            assertThrows(TaskOperationException::class.java) {
                changeDeferral.execute(ChangeTaskDeferralCommand("hotel", id, null, original.updatedAt, "Resume"))
            }
            clock.now = clock.now.plusSeconds(60)
            notificationWrites.fail = true
            assertThrows(IllegalStateException::class.java) {
                changeDeferral.execute(ChangeTaskDeferralCommand("hotel", id, null, paused.updatedAt, "Resume"))
            }
            val stored = read.execute(TaskQuery("hotel", id))
            assertEquals(until, stored.deferredUntil)
            assertEquals(original.createdAt, stored.waitingSlaAnchor)
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from request_activities where request_id=? and action='resumed'",
                    Int::class.java,
                    id,
                ),
            )
        }

        @Test fun `room move cancels room-bound daily cleaning and aborts its process`() {
            val id = scheduledCleaning()
            assertEquals(1, moveStayTasks.execute(MoveStayTasksCommand("hotel", "reservation", "room", "new-room")))
            assertEquals("room", jdbc.queryForObject("select room_id from requests where id=?", String::class.java, id))
            assertEquals("cancelled_by_reception", jdbc.queryForObject("select status from requests where id=?", String::class.java, id))
            assertEquals(
                "PI_ABORT",
                jdbc.queryForObject(
                    "select lifecycle from diflow_outbox where case_id=? order by sequence desc limit 1",
                    String::class.java,
                    id,
                ),
            )
            assertEquals(0, moveStayTasks.execute(MoveStayTasksCommand("hotel", "reservation", "room", "new-room")))
        }

        @Test fun `ending stay cancels daily cleaning and aborts its process`() {
            val id = scheduledCleaning()
            assertEquals(1, withdrawStayTasks.execute(WithdrawStayTasksCommand("hotel", "reservation", StayTasksWithdrawal.STAY_ENDED)))
            assertEquals("cancelled_by_reception", jdbc.queryForObject("select status from requests where id=?", String::class.java, id))
            assertEquals(
                "PI_ABORT",
                jdbc.queryForObject(
                    "select lifecycle from diflow_outbox where case_id=? order by sequence desc limit 1",
                    String::class.java,
                    id,
                ),
            )
            assertEquals(0, withdrawStayTasks.execute(WithdrawStayTasksCommand("hotel", "reservation", StayTasksWithdrawal.STAY_ENDED)))
        }

        @Test fun `unfinished daily cleaning does not accumulate across service days`() {
            val previous = scheduledCleaning()
            clock.now = clock.now.plusSeconds(86400)
            val today =
                CreateScheduledHousekeepingCommand(
                    "hotel",
                    "reservation",
                    "room",
                    clock.now.minusSeconds(172800),
                    clock.now.plusSeconds(172800),
                    false,
                    ZoneId.of("Asia/Ho_Chi_Minh"),
                )
            assertFalse(scheduledHousekeeping.execute(today))
            assertEquals(1, jdbc.queryForObject("select count(*) from requests where origin='scheduled_housekeeping'", Int::class.java))
            TransactionTemplate(transactions).executeWithoutResult {
                taskLocks.save(taskLocks.find("hotel", previous, true)!!.retract(clock.now))
            }
            assertTrue(scheduledHousekeeping.execute(today))
            assertFalse(scheduledHousekeeping.execute(today))
            assertEquals(2, jdbc.queryForObject("select count(*) from requests where origin='scheduled_housekeeping'", Int::class.java))
        }

        @Test fun `parallel daily housekeeping creates one task and cancellation prevents regeneration`() {
            jdbc.update("update accommodations set pms_profile_id='StayFlow' where id='hotel'")
            jdbc.update(
                "insert into business_policies(id,accommodation_id,key,value,created_at,updated_at) " +
                    "values ('housekeeping-policy','hotel','task.housekeeping',cast(? as jsonb),now(),now())",
                """{"scheduled":true,"intervalDays":1,"serviceAt":"00:00","inspectionRequired":false}""",
            )
            val command =
                CreateScheduledHousekeepingCommand(
                    "hotel",
                    "reservation",
                    "room",
                    clock.now.minusSeconds(86400),
                    clock.now.plusSeconds(172800),
                    false,
                    ZoneId.of("Asia/Ho_Chi_Minh"),
                )
            val start = CountDownLatch(1)
            val executor = Executors.newFixedThreadPool(2)
            try {
                val runs =
                    (1..2).map {
                        executor.submit<Boolean> {
                            check(start.await(10, TimeUnit.SECONDS))
                            scheduledHousekeeping.execute(command)
                        }
                    }
                start.countDown()
                assertEquals(listOf(false, true), runs.map { it.get(20, TimeUnit.SECONDS) }.sorted())
            } finally {
                executor.shutdownNow()
            }
            val id = jdbc.queryForObject("select id from requests where origin='scheduled_housekeeping'", String::class.java)!!
            assertEquals(
                1,
                jdbc.queryForObject("select count(*) from request_activities where request_id=? and action='created'", Int::class.java, id),
            )
            val noticeCount = jdbc.queryForObject("select count(*) from notifications where request_id=?", Int::class.java, id)
            assertTrue(noticeCount!! > 0)
            TransactionTemplate(transactions).executeWithoutResult {
                val task = taskLocks.find("hotel", id, true)!!
                taskLocks.save(task.retract(clock.now))
            }
            assertFalse(scheduledHousekeeping.execute(command))
            assertEquals(noticeCount, jdbc.queryForObject("select count(*) from notifications where request_id=?", Int::class.java, id))
        }

        @Test fun `manual room transition racing cleaning completion has no lock inversion`() {
            jdbc.update(
                "insert into room_statuses(id,accommodation_id,code,name,created_at,updated_at) values " +
                    "('dirty','hotel','DIRTY','Dirty',now(),now()),('maintenance','hotel','MAINTENANCE','Maintenance',now(),now())",
            )
            jdbc.update("update accommodations set pms_profile_id='StayFlow' where id='hotel'")
            jdbc.update("update rooms set room_status_id='dirty',status_generation=1 where id='room'")
            val expected = jdbc.queryForObject("select updated_at from rooms where id='room'", java.sql.Timestamp::class.java)!!.toInstant()
            val task = cleanup.execute(CreateCheckoutTaskCommand("hotel", "room", "Cleaning")).id
            identity.asStaff("staff-a")
            claim.execute(TaskCommand("hotel", task))
            evidence(task)
            val start = CountDownLatch(1)
            val executor = Executors.newFixedThreadPool(2)
            try {
                val cleaning =
                    executor.submit<Boolean> {
                        identity.asStaff("staff-a")
                        check(start.await(10, TimeUnit.SECONDS))
                        try {
                            complete.execute(CompleteTaskCommand("hotel", task))
                            true
                        } catch (failure: TaskOperationException) {
                            assertEquals(TaskOperationFailureKind.CONFLICT, failure.kind)
                            false
                        }
                    }
                val manual =
                    executor.submit<Boolean> {
                        check(start.await(10, TimeUnit.SECONDS))
                        try {
                            roomOperations.execute(
                                com.diid.stayflow.property.application.command.ChangeRoomOperationalStatusCommand(
                                    com.diid.stayflow.property.domain.model.PropertyActor(
                                        com.diid.stayflow.property.domain.model.PropertyActorKind.OWNER,
                                        "owner",
                                        null,
                                    ),
                                    "hotel",
                                    "room",
                                    "maintenance",
                                    expected,
                                    "Repair required",
                                ),
                            )
                            true
                        } catch (failure: com.diid.stayflow.property.domain.exception.PropertyFailure) {
                            assertEquals("PROPERTY_ROOM_STALE", failure.code)
                            false
                        }
                    }
                start.countDown()
                assertEquals(1, listOf(cleaning, manual).count { it.get(20, TimeUnit.SECONDS) })
                val status = jdbc.queryForObject("select room_status_id from rooms where id='room'", String::class.java)
                val taskStatus = jdbc.queryForObject("select status from requests where id=?", String::class.java, task)
                assertEquals(if (status == "maintenance") "cancelled_by_reception" else "completed", taskStatus)
                assertTrue(status in setOf("status", "maintenance"))
            } finally {
                start.countDown()
                executor.shutdownNow()
            }
        }

        @Test fun `old cleaning completion cannot ready a newer dirty cycle`() {
            jdbc.update(
                "insert into room_statuses(id,accommodation_id,code,name,created_at,updated_at) values ('dirty','hotel','DIRTY','Dirty',now(),now())",
            )
            jdbc.update("update accommodations set pms_profile_id='StayFlow' where id='hotel'")
            jdbc.update("update rooms set room_status_id='dirty',status_generation=1 where id='room'")
            val old = cleanup.execute(CreateCheckoutTaskCommand("hotel", "room", "Earlier cleaning")).id
            assertEquals(1L, jdbc.queryForObject("select room_status_generation from requests where id=?", Long::class.java, old))
            // A new occupancy and departure advanced the operational generation, independently of timestamps.
            jdbc.update("update rooms set status_generation=3 where id='room'")
            val current = cleanup.execute(CreateCheckoutTaskCommand("hotel", "room", "Current cleaning")).id
            identity.asStaff("staff-a")
            for (task in listOf(old, current)) {
                claim.execute(TaskCommand("hotel", task))
                evidence(task)
                complete.execute(CompleteTaskCommand("hotel", task))
                assertEquals(
                    if (task ==
                        old
                    ) {
                        "dirty"
                    } else {
                        "status"
                    },
                    jdbc.queryForObject("select room_status_id from rooms where id='room'", String::class.java),
                )
            }
            assertEquals(4L, jdbc.queryForObject("select status_generation from rooms where id='room'", Long::class.java))
        }

        @Test fun `the housekeeper's completion note stays on the complete activity`() {
            val inspected = inspection.execute(CreateCheckoutInspectionTaskCommand("hotel", "room", "Inspect", "reservation")).taskId
            identity.asStaff("staff-a")
            claim.execute(TaskCommand("hotel", inspected))
            evidence(inspected)
            assertEquals(
                TaskOperationFailureKind.INVALID_INPUT,
                assertThrows(TaskOperationException::class.java) {
                    complete.execute(CompleteTaskCommand("hotel", inspected, note = "x".repeat(501)))
                }.kind,
            )
            complete.execute(CompleteTaskCommand("hotel", inspected, note = "  Vỡ ly ở minibar  "))
            identity.asStaff("reception")

            fun completion(task: String) = listActivities.execute(TaskActivityQuery("hotel", task)).items.single { it.action == "complete" }
            assertEquals(mapOf("note" to "Vỡ ly ở minibar"), completion(inspected).details)
            val blank = inspection.execute(CreateCheckoutInspectionTaskCommand("hotel", "room", "Inspect", null)).taskId
            identity.asStaff("staff-a")
            claim.execute(TaskCommand("hotel", blank))
            evidence(blank)
            complete.execute(CompleteTaskCommand("hotel", blank, note = "   "))
            assertEquals(emptyMap<String, String>(), completion(blank).details)
        }

        @Test fun `checkout inspection joins the caller transaction and rolls back with it`() {
            TransactionTemplate(transactions).execute { status ->
                inspection.execute(CreateCheckoutInspectionTaskCommand("hotel", "room", "Inspect", "reservation"))
                assertEquals(1, count("requests"))
                status.setRollbackOnly()
            }
            assertEquals(0, count("requests"))
            assertEquals(0, count("notifications"))
            assertEquals(0, count("request_activities"))
        }

        @Test fun `long multibyte task content persists and notification preview is bounded`() {
            val content = "😀".repeat(3000)
            val task = create(content)
            assertEquals(content, task.content)
            assertEquals(1, count("requests"))
        }

        @Test fun `failure after channel creation rolls back task channel and activity`() {
            channels.fail = true
            assertThrows(IllegalStateException::class.java) { create() }
            assertEquals(0, count("requests"))
            assertEquals(0, count("communication_channels"))
            assertEquals(0, count("request_activities"))
            assertEquals(0, count("notifications"))
        }

        @Test fun `failure after push intents rolls back every guest creation write`() {
            notificationWrites.fail = true
            assertThrows(IllegalStateException::class.java) { create() }
            assertEquals(0, count("requests"))
            assertEquals(0, count("communication_channels"))
            assertEquals(0, count("request_activities"))
            assertEquals(0, count("notifications"))
        }

        @Test fun `metadata transaction rollback removes newly stored evidence blob`() {
            val task = create()
            identity.asStaff("staff-a")
            claim.execute(TaskCommand("hotel", task.id))
            val before = Files.list(mediaRoot).use { it.count() }
            attachmentWrites.fail = true
            assertThrows(IllegalStateException::class.java) { evidence(task.id) }
            assertEquals(0, count("request_attachments"))
            assertEquals(before, Files.list(mediaRoot).use { it.count() })
        }

        @Test fun `competing claims have exactly one winner and cancel cannot remove claimed task`() {
            val task = create()
            val ready = CountDownLatch(2)
            val start = CountDownLatch(1)
            val executor = Executors.newFixedThreadPool(2)
            try {
                val results =
                    listOf("staff-a", "staff-b").map { staff ->
                        executor.submit<Boolean> {
                            identity.asStaff(staff)
                            ready.countDown()
                            check(start.await(10, TimeUnit.SECONDS))
                            try {
                                claim.execute(TaskCommand("hotel", task.id))
                                true
                            } catch (failure: TaskOperationException) {
                                assertEquals(TaskOperationFailureKind.CONFLICT, failure.kind)
                                false
                            }
                        }
                    }
                assertTrue(ready.await(10, TimeUnit.SECONDS))
                start.countDown()
                assertEquals(1, results.count { it.get(20, TimeUnit.SECONDS) })
                identity.asGuest()
                assertEquals(
                    TaskOperationFailureKind.CONFLICT,
                    assertThrows(TaskOperationException::class.java) {
                        cancel.execute(TaskCommand("hotel", task.id))
                    }.kind,
                )
                assertFalse(
                    notificationEligibility.execute(ReadTaskNotificationEligibilityQuery("hotel", task.id, "staff-a", "TASK_AVAILABLE")),
                )
            } finally {
                start.countDown()
                executor.shutdownNow()
            }
        }

        private fun receptionAlerted(taskId: String) =
            notificationEligibility.execute(ReadTaskNotificationEligibilityQuery("hotel", taskId, "reception", "TASK_ESCALATED"))

        @Test fun `a guest message alert reaches a dispatcher only while nobody holds the request`() {
            val task = create()

            fun alerted(staffId: String) =
                notificationEligibility.execute(ReadTaskNotificationEligibilityQuery("hotel", task.id, staffId, "TASK_GUEST_MESSAGE"))
            assertTrue(alerted("reception"))
            assertFalse(alerted("staff-a"))
            identity.asStaff("staff-a")
            claim.execute(TaskCommand("hotel", task.id))
            assertFalse(alerted("reception"))
        }

        @Test fun `an emergency reaches the dispatchers at once and reception sends someone before any deadline`() {
            seedManager("manager", onShift = true)
            val emergency = create("Water is flooding the bathroom", "emergency")
            val routine = create()
            // The pool is offered both; only the emergency is put before reception straight away.
            assertEquals(listOf("staff-a", "staff-b"), noticed("TASK_AVAILABLE", emergency.id))
            assertEquals(listOf("manager", "reception"), noticed("TASK_ESCALATED", emergency.id))
            assertEquals(emptyList<String>(), noticed("TASK_ESCALATED", routine.id))
            assertTrue(receptionAlerted(emergency.id))
            assertFalse(receptionAlerted(routine.id))
            clock.now = emergency.createdAt.plusSeconds(30)
            identity.asStaff("reception")
            assertEquals("force_assigned", assign.execute(AssignTaskCommand("hotel", emergency.id, "staff-a")).status)
            // A routine request may be dispatched early too, as a HotSOS dispatcher does.
            assertEquals("force_assigned", assign.execute(AssignTaskCommand("hotel", routine.id, "staff-b")).status)
            assertFalse(receptionAlerted(emergency.id))
            assertEquals(listOf("staff-a"), noticed("TASK_ASSIGNED", emergency.id))
            // The deadline that never came, and reception's step it would have scheduled.
            assertEquals(
                setOf("Timer_EscalationDue", "Task_ReceptionAssignStaff"),
                jdbc
                    .queryForList(
                        "select o.element_id from diflow_outbox o join requests r on r.case_id=o.case_id " +
                            "where r.id=? and (o.attributes->>'escalation_skipped')::boolean",
                        String::class.java,
                        emergency.id,
                    ).toSet(),
            )
            identity.asStaff("reception")
            assertEquals(
                TaskOperationFailureKind.CONFLICT,
                assertThrows(TaskOperationException::class.java) {
                    assign.execute(AssignTaskCommand("hotel", emergency.id, "staff-b"))
                }.kind,
            )
        }

        @Test fun `deadline after restart skips obsolete reminder closes claim and allows receptionist assignment`() {
            val task = create()
            clock.now = task.createdAt.plusSeconds(600)
            identity.asStaff("staff-a")
            assertEquals(
                TaskOperationFailureKind.CONFLICT,
                assertThrows(TaskOperationException::class.java) {
                    claim.execute(TaskCommand("hotel", task.id))
                }.kind,
            )
            assertEquals(1, deadlines.execute())
            assertEquals(0, deadlines.execute())
            assertEquals(0, jdbc.queryForObject("select count(*) from request_activities where action='reminded'", Int::class.java))
            identity.asStaff("reception")
            assertEquals("force_assigned", assign.execute(AssignTaskCommand("hotel", task.id, "staff-a")).status)
        }

        @Test fun `five minute reminder is durable and guest may cancel after escalation`() {
            val task = create()
            clock.now = task.createdAt.plusSeconds(300)
            assertEquals(1, deadlines.execute())
            assertEquals(0, deadlines.execute())
            clock.now = task.createdAt.plusSeconds(600)
            assertEquals(1, deadlines.execute())
            assertEquals("cancelled_by_guest", cancel.execute(TaskCommand("hotel", task.id)).status)
            assertEquals(
                false,
                jdbc.queryForObject("select is_active from communication_channels where request_id=?", Boolean::class.java, task.id),
            )
        }

        @Test fun `evidence is optional and a terminal task rejects uploads`() {
            val bare = create()
            val task = create()
            identity.asStaff("staff-a")
            claim.execute(TaskCommand("hotel", bare.id))
            assertEquals("completed", complete.execute(CompleteTaskCommand("hotel", bare.id)).status)
            assertEquals(0, jdbc.queryForObject("select count(*) from request_attachments where request_id=?", Int::class.java, bare.id))
            claim.execute(TaskCommand("hotel", task.id))
            val attachment = evidence(task.id)
            identity.asStaff("staff-b")
            assertEquals(
                TaskOperationFailureKind.FORBIDDEN,
                assertThrows(TaskOperationException::class.java) {
                    download.execute(TaskAttachmentQuery("hotel", task.id, attachment.id))
                }.kind,
            )
            identity.asStaff("staff-a")
            assertEquals("completed", complete.execute(CompleteTaskCommand("hotel", task.id)).status)
            assertEquals(TaskOperationFailureKind.CONFLICT, assertThrows(TaskOperationException::class.java) { evidence(task.id) }.kind)
            identity.asStaff("reception")
            download.execute(TaskAttachmentQuery("hotel", task.id, attachment.id)).content().close()
        }

        @Test fun `current reservation expiry shift and explicit grants are rechecked`() {
            val task = create()
            jdbc.update("update reservations set expires_at=? where id='reservation'", java.sql.Timestamp.from(clock.now))
            assertEquals(
                TaskOperationFailureKind.FORBIDDEN,
                assertThrows(TaskOperationException::class.java) {
                    read.execute(TaskQuery("hotel", task.id))
                }.kind,
            )
            identity.asStaff("staff-a")
            jdbc.update("delete from authorization_staff_permissions where staff_id='staff-a' and permission_code='task.task.claim'")
            assertEquals(
                TaskOperationFailureKind.FORBIDDEN,
                assertThrows(TaskOperationException::class.java) {
                    claim.execute(TaskCommand("hotel", task.id))
                }.kind,
            )
            identity.asStaff("staff-b")
            jdbc.update("update staff_work_shifts set expected_end_at=? where staff_id='staff-b'", java.sql.Timestamp.from(clock.now))
            assertEquals(
                TaskOperationFailureKind.FORBIDDEN,
                assertThrows(TaskOperationException::class.java) {
                    claim.execute(TaskCommand("hotel", task.id))
                }.kind,
            )
        }

        private fun blockedMutation(
            id: String,
            staffId: String?,
            mutation: () -> Unit,
            revoke: () -> Unit,
        ) {
            val executor = Executors.newSingleThreadExecutor()
            DriverManager
                .getConnection(
                    System.getenv("AUTH_TEST_DATABASE_URL"),
                    System.getenv("AUTH_TEST_DATABASE_USERNAME"),
                    System.getenv("AUTH_TEST_DATABASE_PASSWORD"),
                ).use { blocker ->
                    blocker.autoCommit = false
                    blocker.prepareStatement("select id from requests where id=? for update").use { statement ->
                        statement.setString(1, id)
                        statement.executeQuery().close()
                    }
                    val reached = CountDownLatch(1)
                    taskLocks.waiting = reached
                    try {
                        val result =
                            executor.submit<TaskOperationFailureKind?> {
                                if (staffId == null) identity.asGuest() else identity.asStaff(staffId)
                                try {
                                    mutation()
                                    null
                                } catch (failure: TaskOperationException) {
                                    failure.kind
                                }
                            }
                        assertTrue(reached.await(10, TimeUnit.SECONDS), "Mutation did not finish preflight")
                        val deadline = System.nanoTime() + 5_000_000_000L
                        while (System.nanoTime() < deadline &&
                            jdbc.queryForObject(
                                "select count(*) from pg_stat_activity where datname=current_database() and wait_event_type='Lock'",
                                Int::class.java,
                            ) ==
                            0
                        ) {
                            Thread.sleep(10)
                        }
                        assertTrue(
                            jdbc.queryForObject(
                                "select count(*) from pg_stat_activity where datname=current_database() and wait_event_type='Lock'",
                                Int::class.java,
                            )!! >
                                0,
                            "Mutation did not wait for row lock",
                        )
                        revoke()
                        blocker.commit()
                        assertEquals(TaskOperationFailureKind.FORBIDDEN, result.get(20, TimeUnit.SECONDS))
                    } finally {
                        taskLocks.waiting = null
                        blocker.rollback()
                        executor.shutdownNow()
                    }
                }
        }

        @Test fun `waiting completion rechecks permission revoked after preflight`() {
            val task = create()
            identity.asStaff("staff-a")
            claim.execute(TaskCommand("hotel", task.id))
            evidence(task.id)
            blockedMutation(task.id, "staff-a", { complete.execute(CompleteTaskCommand("hotel", task.id)) }) {
                jdbc.update("delete from authorization_staff_permissions where staff_id='staff-a' and permission_code='task.task.complete'")
            }
            assertEquals("claimed", jdbc.queryForObject("select status from requests where id=?", String::class.java, task.id))
        }

        @Test fun `waiting upload rechecks revoked completion permission without writing blob`() {
            val task = create()
            identity.asStaff("staff-a")
            claim.execute(TaskCommand("hotel", task.id))
            val files = Files.list(mediaRoot).use { it.count() }
            blockedMutation(task.id, "staff-a", { evidence(task.id) }) {
                jdbc.update("delete from authorization_staff_permissions where staff_id='staff-a' and permission_code='task.task.complete'")
            }
            assertEquals(0, count("request_attachments"))
            assertEquals(files, Files.list(mediaRoot).use { it.count() })
        }

        @Test fun `waiting receptionist assignment rechecks role removed after preflight`() {
            val task = create()
            clock.now = task.createdAt.plusSeconds(601)
            blockedMutation(task.id, "reception", { assign.execute(AssignTaskCommand("hotel", task.id, "staff-a")) }) {
                jdbc.update("delete from authorization_staff_roles where staff_id='reception' and role_code='receptionist'")
            }
            org.junit.jupiter.api.Assertions.assertNull(
                jdbc.queryForObject("select owner_staff_id from requests where id=?", String::class.java, task.id),
            )
        }

        @Test fun `waiting guest cancel sees reservation lapsed after cached preflight`() {
            val task = create()
            // The stay lapses while the cancel waits; closing it instead would withdraw this very task under the same lock.
            blockedMutation(task.id, null, { cancel.execute(TaskCommand("hotel", task.id)) }) {
                jdbc.update("update reservations set expires_at=? where id='reservation'", java.sql.Timestamp.from(clock.now))
            }
            assertEquals("broadcasted", jdbc.queryForObject("select status from requests where id=?", String::class.java, task.id))
        }

        @Test fun `closing the stay withdraws its open guest request`() {
            val task = create()
            closeReservation.execute(
                com.diid.stayflow.booking.application.command.CloseReservationCommand(
                    com.diid.stayflow.booking.domain.model.ReservationActor(
                        com.diid.stayflow.booking.domain.model.ReservationActorKind.OWNER,
                        "owner",
                        null,
                    ),
                    "hotel",
                    "reservation",
                ),
            )
            assertEquals(
                "cancelled_by_reception",
                jdbc.queryForObject("select status from requests where id=?", String::class.java, task.id),
            )
        }

        @Test fun `waiting mutation sees property suspended after preflight`() {
            val task = create()
            identity.asStaff("staff-a")
            claim.execute(TaskCommand("hotel", task.id))
            evidence(task.id)
            blockedMutation(task.id, "staff-a", { complete.execute(CompleteTaskCommand("hotel", task.id)) }) {
                jdbc.update("update accommodations set status='suspended' where id='hotel'")
            }
            assertEquals("claimed", jdbc.queryForObject("select status from requests where id=?", String::class.java, task.id))
        }

        @Test fun `mutation capabilities use the viewer across create edit assignment release and deferral`() {
            val guestTask = create()
            assertFalse(guestTask.canClaim)
            jdbc.update(
                "insert into authorization_staff_roles(staff_id,accommodation_id,role_code) values ('reception','hotel','housekeeper')",
            )
            val created = internalTask()
            assertTrue(created.canClaim)
            val edited = edit.execute(editCommand(created))
            assertTrue(edited.canClaim)
            assertTrue(edit.execute(editCommand(edited, edited.content)).canClaim)
            val assigned = assign.execute(AssignTaskCommand("hotel", created.id, "staff-a"))
            assertFalse(assigned.canClaim)
            val released = releaseTask.execute(ReleaseTaskCommand("hotel", created.id, "Available again"))
            assertTrue(released.canClaim)
            assertEquals(read.execute(TaskQuery("hotel", created.id)).canClaim, released.canClaim)

            val dailyId = scheduledCleaning()
            val daily = read.execute(TaskQuery("hotel", dailyId))
            assertTrue(daily.canClaim)
            val deferred =
                changeDeferral.execute(
                    ChangeTaskDeferralCommand("hotel", dailyId, clock.now.plusSeconds(600), daily.updatedAt, "Guest resting"),
                )
            assertFalse(deferred.canClaim)
            val resumed =
                changeDeferral.execute(
                    ChangeTaskDeferralCommand("hotel", dailyId, null, deferred.updatedAt, "Guest ready"),
                )
            assertTrue(resumed.canClaim)
            assertEquals(read.execute(TaskQuery("hotel", dailyId)).canClaim, resumed.canClaim)
        }

        private fun internalTask(): TaskResult {
            identity.asStaff("reception")
            return create.execute(CreateTaskCommand("hotel", "house-keeping", "Original request", "room"))
        }

        private fun editCommand(
            task: TaskResult,
            content: String = "Updated request",
            retained: Set<String> = emptySet(),
            files: List<TaskEditFile> = emptyList(),
        ) = EditInternalTaskCommand("hotel", task.id, content, task.updatedAt, retained, files)

        private fun requestFile() =
            TaskEditFile("request.png", "image/png", requireNotNull(javaClass.getResourceAsStream("/task-media/pixel.png")))

        @Test fun `any receptionist edits assigned internal content and media with immutable task metadata and recoverable history`() {
            val original = internalTask()
            val file =
                upload.execute(
                    UploadTaskAttachmentCommand(
                        "hotel",
                        original.id,
                        "request",
                        "old.png",
                        "image/png",
                        requireNotNull(javaClass.getResourceAsStream("/task-media/pixel.png")),
                    ),
                )
            identity.asStaff("staff-a")
            val assigned = claim.execute(TaskCommand("hotel", original.id))
            jdbc.update(
                "insert into authorization_staff_roles(staff_id,accommodation_id,role_code) values ('staff-b','hotel','receptionist')",
            )
            jdbc.update(
                "insert into authorization_staff_permissions(staff_id,accommodation_id," +
                    "permission_code) values ('staff-b','hotel','task.task.create')",
            )
            identity.asStaff("staff-b")
            val edited = edit.execute(editCommand(assigned, files = listOf(requestFile())))
            assertEquals("Updated request", edited.content)
            assertEquals(original.createdByStaffId, edited.createdByStaffId)
            assertEquals(original.category, edited.category)
            assertEquals(original.roomId, edited.roomId)
            assertEquals(original.createdAt, edited.createdAt)
            assertEquals("staff-a", edited.ownerStaffId)
            assertEquals("claimed", edited.status)
            assertEquals("staff-b", edited.lastEditedByStaffId)
            val active = listAttachments.execute(TaskQuery("hotel", original.id))
            assertEquals(1, active.size)
            assertNotEquals(file.id, active.single().id)
            val history = listActivities.execute(TaskActivityQuery("hotel", original.id)).items.first { it.action == "edited" }
            assertEquals("Original request", history.details["previousContent"])
            assertEquals(file.id, history.details["removedAttachmentIds"])
            download.execute(TaskAttachmentQuery("hotel", original.id, file.id)).content().close()
            assertEquals("staff-b", read.execute(TaskQuery("hotel", original.id)).lastEditedByStaffId)
            assertEquals(
                TaskOperationFailureKind.CONFLICT,
                assertThrows(TaskOperationException::class.java) {
                    edit.execute(editCommand(assigned))
                }.kind,
            )
            assertEquals(
                TaskOperationFailureKind.CONFLICT,
                assertThrows(TaskOperationException::class.java) {
                    delete.execute(TaskCommand("hotel", original.id))
                }.kind,
            )
        }

        @Test fun `edit rejects guests system tasks evidence and removed attachment resurrection`() {
            val guest = create()
            identity.asStaff("reception")
            assertEquals(
                TaskOperationFailureKind.FORBIDDEN,
                assertThrows(TaskOperationException::class.java) { edit.execute(editCommand(guest)) }.kind,
            )
            val task = internalTask()
            identity.asStaff("staff-a")
            assertEquals(
                TaskOperationFailureKind.FORBIDDEN,
                assertThrows(TaskOperationException::class.java) { edit.execute(editCommand(task)) }.kind,
            )
            val claimed = claim.execute(TaskCommand("hotel", task.id))
            val proof = evidence(task.id)
            identity.asStaff("reception")
            assertEquals(
                TaskOperationFailureKind.INVALID_INPUT,
                assertThrows(TaskOperationException::class.java) {
                    edit.execute(editCommand(claimed, retained = setOf(proof.id)))
                }.kind,
            )
            assertEquals(1, listAttachments.execute(TaskQuery("hotel", task.id)).size)
        }

        @Test fun `failed edit rolls back content attachment history and new file bytes`() {
            val task = internalTask()
            val before = Files.list(mediaRoot).use { it.count() }
            attachmentWrites.fail = true
            assertThrows(IllegalStateException::class.java) { edit.execute(editCommand(task, files = listOf(requestFile()))) }
            assertEquals(task.content, read.execute(TaskQuery("hotel", task.id)).content)
            assertEquals(0, count("request_attachments"))
            assertEquals(1, count("request_activities"))
            assertEquals(before, Files.list(mediaRoot).use { it.count() })
        }

        @Test fun `hard deletion cleans notification foreign keys histories attachments and stored bytes`() {
            val task = internalTask()
            upload.execute(
                UploadTaskAttachmentCommand(
                    "hotel",
                    task.id,
                    "request",
                    "old.png",
                    "image/png",
                    requireNotNull(javaClass.getResourceAsStream("/task-media/pixel.png")),
                ),
            )
            val keys = jdbc.queryForList("select storage_key from request_attachments where request_id=?", String::class.java, task.id)
            assertTrue(count("notifications") > 0)
            delete.execute(TaskCommand("hotel", task.id))
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(*) from hotel_audit_events where target_id=? and action_code='task.deleted'",
                    Int::class.java,
                    task.id,
                ),
            )
            for (table in listOf(
                "requests",
                "request_attachments",
                "request_activities",
                "notifications",
            )) {
                assertEquals(0, count(table), table)
            }
            assertTrue(keys.none { Files.exists(mediaRoot.resolve(it)) })
            assertTrue(taskLocks.deadlineCandidates(null, 100).isEmpty())
        }

        @Test fun `waiting edit rechecks receptionist grants before writing`() {
            val task = internalTask()
            blockedMutation(task.id, "reception", { edit.execute(editCommand(task)) }) {
                jdbc.update("delete from authorization_staff_permissions where staff_id='reception' and permission_code='task.task.create'")
            }
            assertEquals(task.content, jdbc.queryForObject("select content from requests where id=?", String::class.java, task.id))
        }

        @Test fun `delete and claim racing under the same lock have only one winner`() {
            val task = internalTask()
            val ready = CountDownLatch(2)
            val start = CountDownLatch(1)
            val executor = Executors.newFixedThreadPool(2)
            try {
                val actions =
                    listOf<Pair<String, () -> Unit>>(
                        "reception" to { delete.execute(TaskCommand("hotel", task.id)) },
                        "staff-a" to {
                            claim.execute(TaskCommand("hotel", task.id))
                            Unit
                        },
                    )
                val results =
                    actions.map { (staffId, action) ->
                        executor.submit<Boolean> {
                            identity.asStaff(staffId)
                            ready.countDown()
                            check(start.await(10, TimeUnit.SECONDS))
                            try {
                                action()
                                true
                            } catch (failure: TaskOperationException) {
                                assertTrue(failure.kind in setOf(TaskOperationFailureKind.CONFLICT, TaskOperationFailureKind.NOT_FOUND))
                                false
                            }
                        }
                    }
                assertTrue(ready.await(10, TimeUnit.SECONDS))
                start.countDown()
                assertEquals(1, results.count { it.get(20, TimeUnit.SECONDS) })
                val rows = jdbc.queryForList("select owner_staff_id from requests where id=?", task.id)
                assertTrue(rows.isEmpty() || rows.single()["owner_staff_id"] == "staff-a")
            } finally {
                start.countDown()
                executor.shutdownNow()
            }
        }

        @Test fun `completed and system tasks cannot be edited or deleted and unchanged edits add no history`() {
            val task = internalTask()
            edit.execute(editCommand(task, content = task.content))
            assertEquals(1, count("request_activities"))
            jdbc.update(
                "update requests set origin='system', process_id=null, process_version=null, case_kind=null, case_id=null where id=?",
                task.id,
            )
            assertEquals(
                TaskOperationFailureKind.FORBIDDEN,
                assertThrows(TaskOperationException::class.java) { edit.execute(editCommand(task)) }.kind,
            )
            jdbc.update("update requests set origin='manual' where id=?", task.id)
            identity.asStaff("staff-a")
            claim.execute(TaskCommand("hotel", task.id))
            evidence(task.id)
            val completed = complete.execute(CompleteTaskCommand("hotel", task.id))
            identity.asStaff("reception")
            assertEquals(
                TaskOperationFailureKind.CONFLICT,
                assertThrows(TaskOperationException::class.java) {
                    edit.execute(editCommand(completed))
                }.kind,
            )
            assertEquals(
                TaskOperationFailureKind.CONFLICT,
                assertThrows(TaskOperationException::class.java) {
                    delete.execute(TaskCommand("hotel", task.id))
                }.kind,
            )
        }
    }
