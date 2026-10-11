package com.diid.stayflow.task

import com.diid.stayflow.analytic.application.command.CheckoutRoomInput
import com.diid.stayflow.analytic.application.command.RecordCheckoutProgressCommand
import com.diid.stayflow.analytic.application.port.inbound.RecordCheckoutProgressUseCase
import com.diid.stayflow.authentication.LoginIdentityFixture
import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.booking.application.port.outbound.GuestAccessTokens
import com.diid.stayflow.shared.testing.CapturedVerificationEmail
import com.diid.stayflow.staff.fixture.startFixtureDuty
import com.diid.stayflow.task.application.command.CreateCheckoutInspectionTaskCommand
import com.diid.stayflow.task.application.port.inbound.CreateCheckoutInspectionTaskUseCase
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.context.annotation.Primary
import org.springframework.http.MediaType
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.mock.web.MockMultipartFile
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.AbstractMockHttpServletRequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request
import java.nio.file.Files
import java.time.Instant
import java.util.Base64

@SpringBootTest(
    properties = [
        "task.deadlines.enabled=false",
        "staff.work-shift.expiry-enabled=false",
        "notification.push.enabled=false",
        "communication.voice.enabled=false",
        "communication.runtime.scheduling-enabled=false",
    ],
)
@AutoConfigureMockMvc
@Import(TaskHttpPostgresIntegrationTest.TestAdapters::class, CapturedVerificationEmail.Adapters::class)
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@org.junit.jupiter.api.Tag("integration")
class TaskHttpPostgresIntegrationTest
    @Autowired
    constructor(
        private val mvc: MockMvc,
        private val json: ObjectMapper,
        private val mail: CapturedVerificationEmail,
        private val jdbc: JdbcTemplate,
        private val passwords: PasswordHasher,
        private val guestTokens: GuestAccessTokens,
        private val clock: TaskPostgresIntegrationTest.TestClock,
        private val checkouts: RecordCheckoutProgressUseCase,
        private val inspections: CreateCheckoutInspectionTaskUseCase,
    ) {
        companion object {
            private val mediaRoot = Files.createTempDirectory("task-http-media-")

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
            }
        }

        @TestConfiguration(proxyBeanMethods = false)
        class TestAdapters {
            @Bean @Primary
            fun taskHttpTestClock() = TaskPostgresIntegrationTest.TestClock()
        }

        private lateinit var guest: String
        private lateinit var staff: String
        private val base = "/api/task/accommodations/hotel/tasks"

        @BeforeEach fun seed() {
            clock.now = Instant.parse("2026-09-07T00:00:00Z")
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
            val hash = passwords.passwordHash("correct-password-123")
            for (id in listOf(
                "staff-a",
                "staff-b",
                "reception",
            )) {
                jdbc.update(
                    "insert into auth_staff_credentials(staff_id,accommodation_id,login_identity_id," +
                        "created_at,updated_at) values (?,'hotel',?,now(),now())",
                    id,
                    LoginIdentityFixture.forStaff(jdbc, id, hash),
                )
            }
            guest = guestTokens.issue("reservation", "hotel", clock.now, clock.now.plusSeconds(86400))
            com.diid.stayflow.subscription.SubscribedPropertyFixture
                .assignExisting(jdbc)
            staff = signIn("staff-a@example.test")
        }

        private fun call(
            request: AbstractMockHttpServletRequestBuilder<*>,
            token: String? = guest,
            body: Any? = null,
            expected: Int = 200,
        ): JsonNode {
            if (token != null) request.header("Authorization", "Bearer $token")
            if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(body))
            val response = mvc.perform(request).andReturn().response
            assertEquals(expected, response.status, response.contentAsString)
            return if (response.contentAsString.isBlank()) json.nullNode() else json.readTree(response.contentAsString)
        }

        @Test fun `production guest and staff bearer execute full task and evidence HTTP flow`() {
            call(post(base), body = mapOf("category" to "house-keeping", "content" to "Clean please"), expected = 400)
            call(post("/api/analytic/accommodations/hotel/guest-service-requests"), staff, expected = 403)
            val case = call(post("/api/analytic/accommodations/hotel/guest-service-requests"), expected = 201)
            assertEquals("Process_GuestServiceRequest", case["processId"].asText())
            assertEquals(2, case["processVersion"].asInt())
            val request =
                mapOf(
                    "category" to "house-keeping",
                    "content" to "Clean please",
                    "caseId" to case["caseId"].asText(),
                )
            call(post(base), reception(), request, 400)
            val created = call(post(base), body = request, expected = 201)
            val id = created["id"].asText()
            // The body names only the case; the process and its version are resolved from it.
            assertEquals(
                listOf("GUEST_REQUEST", "Process_GuestServiceRequest", 2),
                jdbc.queryForMap("select case_kind,process_id,process_version from requests where id=?", id).values.toList(),
            )
            assertEquals("TASK_PROCESS_CONFLICT", call(post(base), body = request, expected = 409)["code"].asText())
            assertEquals("broadcasted", created["status"].asText())
            assertTrue(call(get("$base/$id"), staff)["canClaim"].asBoolean())
            assertTrue(call(get(base), staff)["items"].single { it["id"].asText() == id }["canClaim"].asBoolean())
            assertFalse(call(get("$base/$id"), reception())["canClaim"].asBoolean())
            assertFalse(call(get("$base/$id"))["canClaim"].asBoolean())
            assertEquals("reservation", created["reservationId"].asText())
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(*) from communication_channels where request_id=? and is_voice_open=false",
                    Int::class.java,
                    id,
                ),
            )
            assertEquals("claimed", call(post("$base/$id/claim"), staff)["status"].asText())
            val file =
                MockMultipartFile(
                    "file",
                    "evidence.png",
                    "image/png",
                    requireNotNull(
                        javaClass.getResourceAsStream("/task-media/pixel.png"),
                    ).use {
                        it.readBytes()
                    },
                )
            val attachment = call(multipart("$base/$id/attachments").file(file).param("purpose", "evidence"), staff, expected = 201)
            assertFalse(attachment.has("storageKey"))
            // The iOS video player first asks for a byte range and gives up on a whole-file 200 answer.
            val content = "$base/$id/attachments/${attachment["id"].asText()}/content"
            val whole = mvc.perform(get(content).header("Authorization", "Bearer $staff")).andReturn().response
            assertEquals(200, whole.status, whole.contentAsString)
            assertEquals("bytes", whole.getHeader("Accept-Ranges"))
            val part = mvc.perform(get(content).header("Authorization", "Bearer $staff").header("Range", "bytes=1-3")).andReturn().response
            assertEquals(206, part.status)
            assertEquals("bytes 1-3/${whole.contentAsByteArray.size}", part.getHeader("Content-Range"))
            assertArrayEquals(whole.contentAsByteArray.copyOfRange(1, 4), part.contentAsByteArray)
            // Android's expo/fetch sends a body-less POST as one byte without a content type; the note rides the query.
            val completed = post("$base/$id/complete").param("note", "Vỡ ly ở minibar").content(byteArrayOf(0))
            assertEquals("completed", call(completed, staff)["status"].asText())

            fun completion(token: String) = call(get("$base/$id/activities"), token)["items"].single { it["action"].asText() == "complete" }
            assertEquals("Vỡ ly ở minibar", completion(staff)["details"]["note"].asText())
            // The note is internal: the guest sees the step of their own request only.
            assertFalse(completion(guest)["details"].has("note"))
            call(post("$base/$id/cancel"), guest, expected = 409)
            call(get("$base/$id"), guest)
            call(delete("$base/$id"), staff, expected = 403)
            // Version 2 ends the case once the guest has seen the completion: it waits at the notice until then.
            assertEquals(
                listOf("Task_BeginRequest", "Task_PerformService"),
                jdbc.queryForList(
                    "select element_id from diflow_outbox where case_id=? and lifecycle='START' and " +
                        "element_id in ('Task_BeginRequest','Task_PerformService') order by sequence",
                    String::class.java,
                    case["caseId"].asText(),
                ),
            )
            assertEquals(
                listOf("SCHEDULE"),
                jdbc.queryForList(
                    "select lifecycle from diflow_outbox where case_id=? and element_id='Task_NotifyGuestCompletion'",
                    String::class.java,
                    case["caseId"].asText(),
                ),
            )
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from diflow_outbox where case_id=? and element_id='EndEvent_RequestCompleted'",
                    Int::class.java,
                    case["caseId"].asText(),
                ),
            )
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(*) from requests where id=? and case_id=? and process_version=2",
                    Int::class.java,
                    id,
                    case["caseId"].asText(),
                ),
            )
            // The guest opening their completed request is that sight: the notice is done and the case ends, once.
            val seen = call(post("$base/$id/completion-seen"), guest)
            assertEquals("completed", seen["status"].asText())
            assertTrue(seen["ownerStaffId"].isNull)
            val path = { caseSteps(case["caseId"].asText()) }
            assertEquals(
                listOf("Task_NotifyGuestCompletion:START", "Task_NotifyGuestCompletion:COMPLETE", "EndEvent_RequestCompleted:COMPLETE"),
                path().takeLast(3),
            )
            val ended = path()
            call(post("$base/$id/completion-seen"), guest)
            assertEquals(ended, path())
        }

        @Test fun `only the guest of a completed request marks its completion seen`() {
            val id = guestRequest()
            // Open, it has no completion to see; the case is untouched.
            val case = jdbc.queryForObject("select case_id from requests where id=?", String::class.java, id)!!
            val waiting = caseSteps(case)
            assertEquals("TASK_NOT_COMPLETED", call(post("$base/$id/completion-seen"), guest, expected = 409)["code"].asText())
            assertEquals(waiting, caseSteps(case))
            call(post("$base/$id/claim"), staff)
            call(post("$base/$id/complete"), staff)
            val completed = caseSteps(case)
            // Another guest's request, staff and a stranger's token are refused; nothing is recorded.
            jdbc.update(
                "insert into reservations(stay_kind,id,room_id,expires_at,accommodation_id,code) select 'GUEST_QR'," +
                    "'other-reservation', id, ?, accommodation_id, 'TEST0002' from rooms where id = 'room'",
                java.sql.Timestamp.from(clock.now.plusSeconds(86400)),
            )
            val other = guestTokens.issue("other-reservation", "hotel", clock.now, clock.now.plusSeconds(86400))
            call(post("$base/$id/completion-seen"), other, expected = 403)
            call(post("$base/$id/completion-seen"), staff, expected = 403)
            call(post("$base/$id/completion-seen"), null, expected = 401)
            call(post("$base/missing/completion-seen"), guest, expected = 404)
            assertEquals(completed, caseSteps(case))
            call(post("$base/$id/completion-seen"), guest)
            assertEquals("EndEvent_RequestCompleted:COMPLETE", caseSteps(case).last())
        }

        private fun caseSteps(caseId: String) =
            jdbc
                .queryForList(
                    "select element_id || ':' || lifecycle from diflow_outbox where case_id=? order by sequence",
                    String::class.java,
                    caseId,
                ).filterNotNull()

        private fun evidence(id: String) {
            val file =
                MockMultipartFile(
                    "file",
                    "evidence.png",
                    "image/png",
                    requireNotNull(javaClass.getResourceAsStream("/task-media/pixel.png")).use { it.readBytes() },
                )
            call(multipart("$base/$id/attachments").file(file).param("purpose", "evidence"), staff, expected = 201)
        }

        @Test fun `a checkout inspection's claim, hand-overs and completion move its room's checkout case (BPMN-04)`() {
            fun record(step: String) =
                checkouts
                    .execute(
                        RecordCheckoutProgressCommand(
                            "hotel",
                            "booking",
                            step,
                            listOf(CheckoutRoomInput("booking-room", "room")),
                            null,
                            clock.now,
                            trigger = "guest",
                        ),
                    ).cases
                    .single()
            record("opened")
            // The inspection is only sent when reception chooses it; the case reports it as the link the task joins.
            val case = record("inspection_requested")
            val id =
                inspections
                    .execute(
                        CreateCheckoutInspectionTaskCommand(
                            "hotel",
                            "room",
                            "Kiểm tra buồng trước khi khách trả phòng.",
                            "reservation",
                            case.caseId,
                        ),
                    ).taskId
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(*) from requests where id=? and origin='checkout_inspection' and process_id='Process_Checkout' " +
                        "and case_id=?",
                    Int::class.java,
                    id,
                    case.caseId,
                ),
            )
            val reception = reception()
            assertTrue(call(get("$base/$id"), reception)["canClaim"].asBoolean())
            assertTrue(call(get(base), reception)["items"].single { it["id"].asText() == id }["canClaim"].asBoolean())
            call(post("$base/$id/claim"), staff)
            assertFalse(call(get("$base/$id"), reception)["canClaim"].asBoolean())
            call(post("$base/$id/reassign").param("staffId", "staff-b").param("reason", "Phòng gấp"), reception)
            call(post("$base/$id/release").param("reason", "Đau lưng"), signIn("staff-b@example.test"))
            call(post("$base/$id/claim"), staff)
            evidence(id)
            call(post("$base/$id/complete"), staff)
            assertEquals(
                listOf(
                    "START:Task_CheckRoom:staff-a",
                    "REASSIGN:Task_CheckRoom:staff-b",
                    "SUSPEND:Task_CheckRoom:",
                    "RESUME:Task_CheckRoom:staff-a",
                    "COMPLETE:Task_CheckRoom:staff-a",
                    "SCHEDULE:Task_SummarizeCharges:",
                ),
                jdbc.queryForList(
                    "select lifecycle || ':' || element_id || ':' || coalesce(attributes->>'assignee_id', case when " +
                        "lifecycle='START' and element_id='Task_CheckRoom' then actor_id end, '') from diflow_outbox where case_id=? " +
                        "and element_id in ('Task_CheckRoom','Task_SummarizeCharges') order by sequence",
                    String::class.java,
                    case.caseId,
                ),
            )
            assertTrue(
                jdbc
                    .queryForList(
                        "select distinct attributes->>'task_id' from diflow_outbox where case_id=? and element_id='Task_CheckRoom'",
                        String::class.java,
                        case.caseId,
                    ).single() == id,
            )
        }

        private fun reception() = signIn("reception@example.test")

        private fun signIn(email: String): String {
            val credentials = mapOf("type" to "STAFF", "email" to email, "password" to "correct-password-123", "accommodationId" to "hotel")
            val challenge = call(post("/api/authentication/otp/request"), null, credentials)["challengeId"].asText()
            val signed = call(post("/api/authentication/otp/verify"), null, mapOf("challengeId" to challenge, "code" to mail.code(email)))
            val accessToken = signed["accessToken"].asText()
            startFixtureDuty(mvc, json, accessToken)
            return accessToken
        }

        @Test fun `task HTTP blocks anonymous cross accommodation and expired reservation`() {
            call(get(base), null, expected = 401)
            call(post("/api/task/accommodations/another-hotel/tasks"), guest, mapOf("category" to "other", "content" to "No"), 404)
            call(post(base), guest, mapOf("category" to "unrecognized", "content" to "No"), 400)
            jdbc.update("update reservations set expires_at=? where id='reservation'", java.sql.Timestamp.from(clock.now))
            call(get(base), guest, expected = 401)
        }

        @Test fun `mutation response versions can be reused after nanosecond clock writes`() {
            val reception = reception()
            clock.now = clock.now.plusNanos(123_456_789)
            val created = call(post(base), reception, mapOf("category" to "house-keeping", "content" to "Initial"), 201)
            val id = created["id"].asText()
            val edited =
                call(
                    multipart(org.springframework.http.HttpMethod.PUT, "$base/$id")
                        .param("content", "Edited using creation response")
                        .param("expectedUpdatedAt", created["updatedAt"].asText()),
                    reception,
                )
            assertEquals(edited["updatedAt"], call(get("$base/$id"), reception)["updatedAt"])
            clock.now = clock.now.plusSeconds(1).plusNanos(222)
            val claimed = call(post("$base/$id/claim"), staff)
            assertEquals(claimed["updatedAt"], call(get("$base/$id"), reception)["updatedAt"])
            clock.now = clock.now.plusMillis(1).plusNanos(777)
            val released = call(post("$base/$id/release"), staff)
            assertTrue(released["canClaim"].asBoolean())
            assertEquals(released["canClaim"], call(get("$base/$id"), staff)["canClaim"])
            assertEquals(released["updatedAt"], call(get("$base/$id"), reception)["updatedAt"])
            assertEquals(claimed["processingDeadlineAt"], released["processingDeadlineAt"])
            val finalEdit =
                call(
                    multipart(org.springframework.http.HttpMethod.PUT, "$base/$id")
                        .param("content", "Edited using release response")
                        .param("expectedUpdatedAt", released["updatedAt"].asText()),
                    reception,
                )
            assertEquals("Edited using release response", finalEdit["content"].asText())
        }

        @Test fun `receptionist multipart edit accepts only content and request files then deletes unowned task`() {
            val reception = reception()
            val task = call(post(base), reception, mapOf("category" to "house-keeping", "content" to "Initial", "roomId" to "room"), 201)
            val id = task["id"].asText()
            val file =
                MockMultipartFile(
                    "files",
                    "request.png",
                    "image/png",
                    requireNotNull(
                        javaClass.getResourceAsStream("/task-media/pixel.png"),
                    ).use {
                        it.readBytes()
                    },
                )
            val changed =
                call(
                    multipart(org.springframework.http.HttpMethod.PUT, "$base/$id")
                        .file(file)
                        .param("content", "Edited")
                        .param("expectedUpdatedAt", task["updatedAt"].asText())
                        .param("category", "other")
                        .param("roomId", "not-a-room")
                        .param("ownerStaffId", "staff-a"),
                    reception,
                )
            assertEquals("Edited", changed["content"].asText())
            assertEquals("house-keeping", changed["category"].asText())
            assertEquals("room", changed["roomId"].asText())
            assertTrue(changed["ownerStaffId"].isNull)
            val files = call(get("$base/$id/attachments"), reception)
            assertEquals(1, files.size())
            val attachmentId = files[0]["id"].asText()
            call(
                multipart(org.springframework.http.HttpMethod.PUT, "$base/$id")
                    .param("content", "Edited again")
                    .param("expectedUpdatedAt", changed["updatedAt"].asText()),
                reception,
            )
            assertEquals(0, call(get("$base/$id/attachments"), reception).size())
            assertEquals(attachmentId, call(get("$base/$id/attachments/$attachmentId"), reception)["id"].asText())
            val page = call(get(base), reception)
            assertFalse(page["items"][0]["lastEditedAt"].isNull)
            call(delete("$base/$id"), reception, expected = 204)
            call(get("$base/$id"), reception, expected = 404)
        }

        private fun notices(kind: String) =
            jdbc.queryForList("select staff_id from notifications where kind=? order by staff_id", String::class.java, kind)

        /** A request the guest raises from the stay, with its process case, as the PWA sends it. */
        private fun guestRequest(
            category: String = "house-keeping",
            content: String = "Towels",
        ): String {
            val case = call(post("/api/analytic/accommodations/hotel/guest-service-requests"), expected = 201)
            val request =
                mapOf(
                    "category" to category,
                    "content" to content,
                    "processId" to case["processId"].asText(),
                    "processVersion" to case["processVersion"].asInt(),
                    "caseId" to case["caseId"].asText(),
                )
            return call(post(base), body = request, expected = 201)["id"].asText()
        }

        @Test fun `a guest reads the steps of their request but never who handles it or why`() {
            val reception = reception()
            val id = guestRequest()
            call(post("$base/$id/claim"), staff)
            call(post("$base/$id/reassign").param("staffId", "staff-b").param("reason", "Khách khó tính"), reception)
            val held = call(get("$base/$id"), guest)
            assertEquals("force_assigned", held["status"].asText())
            assertTrue(held["ownerStaffId"].isNull)
            assertTrue(call(get(base), guest)["items"].single()["ownerStaffId"].isNull)
            assertEquals("staff-b", call(get("$base/$id"), reception)["ownerStaffId"].asText())
            call(post("$base/$id/release").param("reason", "Đau lưng"), signIn("staff-b@example.test"))
            val steps = call(get("$base/$id/activities"), guest)["items"]
            assertEquals(setOf("created", "claim", "reassign", "release"), steps.map { it["action"].asText() }.toSet())
            // Hand-over reasons, the staff on each side and the actor stay with the hotel.
            assertTrue(steps.all { it["details"].size() == 0 && it["actorStaffId"].isNull })
            assertEquals(2, handovers(id, reception).count { it.has("reason") })
        }

        @Test fun `reception closes a guest request it will not serve with a reason and the case is aborted where it was`() {
            val reception = reception()
            val id = guestRequest()
            call(post("$base/$id/claim"), staff)
            assertEquals(
                "TASK_REASON_REQUIRED",
                call(post("$base/$id/close").param("reason", " "), reception, expected = 400)["code"].asText(),
            )
            call(post("$base/$id/close").param("reason", "x".repeat(501)), reception, expected = 400)
            // Neither the holder nor the guest closes it at the desk.
            call(post("$base/$id/close").param("reason", "Done"), staff, expected = 403)
            call(post("$base/$id/close").param("reason", "Done"), guest, expected = 403)
            // Android's expo/fetch sends a body-less POST as one byte; the reason rides the query.
            val closed = call(post("$base/$id/close").param("reason", " Khách đã nhận tại quầy ").content(byteArrayOf(0)), reception)
            assertEquals(listOf("cancelled_by_reception", "staff-a"), listOf(closed["status"].asText(), closed["ownerStaffId"].asText()))
            assertEquals(
                "TASK_READ_ONLY",
                call(post("$base/$id/close").param("reason", "Again"), reception, expected = 409)["code"].asText(),
            )
            val withdraw = call(get("$base/$id/activities"), reception)["items"].single { it["action"].asText() == "withdraw" }
            assertEquals("Khách đã nhận tại quầy", withdraw["details"]["reason"].asText())
            assertEquals("dispatcher", withdraw["details"]["trigger"].asText())
            // The guest sees the request closed by the hotel, not why.
            assertEquals("cancelled_by_reception", call(get("$base/$id"), guest)["status"].asText())
            val step = call(get("$base/$id/activities"), guest)["items"].single { it["action"].asText() == "withdraw" }
            assertEquals(0, step["details"].size())
            assertEquals(
                false,
                jdbc.queryForObject("select is_active from communication_channels where request_id=?", Boolean::class.java, id),
            )
            assertEquals(
                "PI_ABORT:Task_PerformService",
                jdbc.queryForObject(
                    "select o.lifecycle || ':' || o.element_id from diflow_outbox o join requests r on r.case_id=o.case_id " +
                        "where r.id=? order by o.sequence desc limit 1",
                    String::class.java,
                    id,
                ),
            )
            // A task the desk raised itself is cancelled another way.
            val internal =
                call(post(base), reception, mapOf("category" to "house-keeping", "content" to "Towels", "roomId" to "room"), 201)["id"]
                    .asText()
            call(post("$base/$internal/close").param("reason", "Not needed"), reception, expected = 403)
        }

        @Test fun `a guest message reaches reception while nobody holds the request and then the holder who never opened the chat`() {
            val id = guestRequest()
            val channel = jdbc.queryForObject("select id from communication_channels where request_id=?", String::class.java, id)
            val messages = "/api/communication/accommodations/hotel/channels/$channel/messages"

            fun write(key: String) = call(post(messages), guest, mapOf("clientMessageId" to key, "body" to "Cho thêm 2 chai nước"))

            fun notices(kind: String) =
                jdbc.queryForList(
                    "select staff_id || ':' || (read_at is null) from notifications where kind=? order by staff_id",
                    String::class.java,
                    kind,
                )
            write("first")
            // Nobody holds the request: the dispatcher on duty gets the message itself.
            assertEquals(listOf("reception:true"), notices("TASK_GUEST_MESSAGE"))
            assertEquals(
                "Cho thêm 2 chai nước",
                jdbc.queryForObject("select body from notifications where kind='TASK_GUEST_MESSAGE'", String::class.java),
            )
            assertEquals(emptyList<String>(), notices("CHANNEL_MESSAGE"))
            call(post("$base/$id/claim"), staff)
            // Someone took it: reception's notice is resolved, and the holder hears the guest without joining the chat.
            assertEquals(listOf("reception:false"), notices("TASK_GUEST_MESSAGE"))
            write("second")
            assertEquals(listOf("staff-a:true"), notices("CHANNEL_MESSAGE"))
            assertEquals(1, notices("TASK_GUEST_MESSAGE").size)
        }

        private fun handovers(
            id: String,
            token: String,
        ) = call(get("$base/$id/activities"), token)["items"]
            .filter { it["action"].asText() in setOf("release", "reassign") }
            .map { it["details"] }

        @Test fun `reception reassigns or takes back a held task only with a reason and the holder returns it freely`() {
            val reception = reception()
            val id =
                call(post(base), reception, mapOf("category" to "house-keeping", "content" to "Towels", "roomId" to "room"), 201)["id"]
                    .asText()
            call(post("$base/$id/release").param("reason", "Unheld"), reception, expected = 409).let {
                assertEquals("TASK_NOT_IN_PROGRESS", it["code"].asText())
            }
            call(post("$base/$id/claim"), staff)
            // A self-claim tells nobody: the claimer already knows, and the pool's pending offers stop.
            assertTrue(notices("TASK_ASSIGNED").isEmpty())
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from notifications where request_id=? and push_status='PENDING'",
                    Int::class.java,
                    id,
                ),
            )
            // The holder is never offered as the new owner.
            assertEquals(listOf("staff-b"), call(get("$base/$id/eligible-staff"), reception).map { it["id"].asText() })
            // Reception must say why; the holder and other housekeepers cannot dispatch.
            assertEquals(
                "TASK_REASON_REQUIRED",
                call(post("$base/$id/reassign").param("staffId", "staff-b"), reception, expected = 400)["code"].asText(),
            )
            assertEquals(
                "TASK_REASON_REQUIRED",
                call(post("$base/$id/release").param("reason", "  "), reception, expected = 400)["code"].asText(),
            )
            call(post("$base/$id/reassign").param("staffId", "staff-b").param("reason", "x".repeat(501)), reception, expected = 400)
            call(post("$base/$id/reassign").param("staffId", "staff-b").param("reason", "Busy"), staff, expected = 403)
            call(post("$base/$id/release").param("reason", "Busy"), signIn("staff-b@example.test"), expected = 403)
            assertEquals(
                "TASK_REASSIGN_SAME_STAFF",
                call(post("$base/$id/reassign").param("staffId", "staff-a").param("reason", "Again"), reception, expected = 409)["code"]
                    .asText(),
            )
            call(post("$base/$id/reassign").param("staffId", "reception").param("reason", "Front desk"), reception, expected = 403)
            // Android's expo/fetch sends a body-less POST as one byte; staff and reason ride the query.
            val reassigned =
                call(
                    post("$base/$id/reassign").param("staffId", "staff-b").param("reason", " Phòng 101 gấp ").content(byteArrayOf(0)),
                    reception,
                )
            assertEquals(listOf("force_assigned", "staff-b"), listOf(reassigned["status"].asText(), reassigned["ownerStaffId"].asText()))
            // Only the hand-over by reception tells its new owner.
            assertEquals(listOf("staff-b"), notices("TASK_ASSIGNED"))
            val taken = call(post("$base/$id/release").param("reason", "Khách đổi giờ"), reception)
            assertEquals("broadcasted", taken["status"].asText())
            assertTrue(taken["ownerStaffId"].isNull)
            // Reception released it itself, so only the pool hears about the task again.
            assertTrue(notices("TASK_RELEASED").isEmpty())
            call(post("$base/$id/claim"), staff)
            val returned = call(post("$base/$id/release").content(byteArrayOf(0)), staff)
            assertEquals("broadcasted", returned["status"].asText())
            assertEquals(listOf("reception"), notices("TASK_RELEASED"))
            // The fixed test clock stamps every step alike, so the log is compared without its order.
            assertEquals(
                setOf(
                    mapOf("fromStaffId" to "staff-a", "toStaffId" to "staff-b", "reason" to "Phòng 101 gấp"),
                    mapOf("fromStaffId" to "staff-b", "trigger" to "dispatcher", "reason" to "Khách đổi giờ"),
                    mapOf("fromStaffId" to "staff-a", "trigger" to "self"),
                ),
                handovers(id, reception).map { json.convertValue(it, Map::class.java) }.toSet(),
            )
        }

        @Test fun `a holder returning everything at shift end hands late tasks to reception`() {
            val reception = reception()
            val ids =
                List(2) {
                    call(
                        post(base),
                        reception,
                        mapOf("category" to "house-keeping", "content" to "Task $it", "roomId" to "room"),
                        201,
                    )["id"]
                        .asText()
                }
            ids.forEach { call(post("$base/$it/claim"), staff) }
            assertEquals(0, call(post("$base/release-held"), signIn("staff-b@example.test")).size())
            clock.now = clock.now.plusSeconds(601)
            val released = call(post("$base/release-held").param("reason", "Hết ca").content(byteArrayOf(0)), staff)
            assertEquals(ids.sorted(), released.map { it["id"].asText() }.sorted())
            assertTrue(released.all { it["status"].asText() == "escalated_to_reception" && it["ownerStaffId"].isNull })
            assertEquals(listOf("reception", "reception"), notices("TASK_RELEASED"))
            assertEquals(
                mapOf("fromStaffId" to "staff-a", "trigger" to "shift_ending", "reason" to "Hết ca"),
                json.convertValue(handovers(ids.first(), reception).single(), Map::class.java),
            )
            assertEquals(0, call(post("$base/release-held"), staff).size())
        }

        @Test fun `category and open predicates precede pagination and retain partial visibility`() {
            val reception = reception()
            val houses =
                List(2) {
                    call(post(base), reception, mapOf("category" to "house-keeping", "content" to "Open house $it"), 201)["id"].asText()
                }
            call(post(base), reception, mapOf("category" to "maintenance", "content" to "Open maintenance"), 201)
            val closed = call(post(base), reception, mapOf("category" to "house-keeping", "content" to "Closed"), 201)["id"].asText()
            jdbc.update("update requests set status='completed' where id=?", closed)

            fun page(
                token: String,
                page: Int = 0,
            ) = call(
                get(base)
                    .param("category", "house-keeping")
                    .param("status", "open")
                    .param("size", "1")
                    .param("page", page.toString()),
                token,
            )
            val first = page(reception)
            val second = page(reception, 1)
            assertTrue(first["hasNext"].asBoolean())
            assertFalse(second["hasNext"].asBoolean())
            assertEquals(houses.toSet(), listOf(first, second).map { it["items"][0]["id"].asText() }.toSet())
            call(post("$base/${houses.first()}/claim"), staff)
            val restricted = page(signIn("staff-b@example.test"))
            assertFalse(restricted["hasNext"].asBoolean())
            assertEquals(houses.last(), restricted["items"][0]["id"].asText())
            call(get(base).param("category", "unknown"), reception, expected = 400)
        }
    }
