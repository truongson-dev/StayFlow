package com.diid.stayflow.notification

import com.diid.stayflow.authentication.LoginIdentityFixture
import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.communication.application.command.CommunicationActorInput
import com.diid.stayflow.communication.application.command.SendMessageCommand
import com.diid.stayflow.communication.application.port.inbound.SendMessageUseCase
import com.diid.stayflow.notification.application.port.inbound.DispatchPushNotificationsUseCase
import com.diid.stayflow.notification.application.port.outbound.AndroidPushTransport
import com.diid.stayflow.notification.application.port.outbound.PushSendOutcome
import com.diid.stayflow.notification.application.port.outbound.PushWakeup
import com.diid.stayflow.notification.domain.model.Notification
import com.diid.stayflow.notification.domain.model.PushDevice
import com.diid.stayflow.shared.testing.CapturedVerificationEmail
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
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
import org.springframework.test.annotation.DirtiesContext
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.Base64
import java.util.concurrent.CopyOnWriteArrayList

@SpringBootTest
@AutoConfigureMockMvc
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
@Import(ChannelNotificationHttpPostgresIntegrationTest.Adapters::class, CapturedVerificationEmail.Adapters::class)
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@org.junit.jupiter.api.Tag("integration")
class ChannelNotificationHttpPostgresIntegrationTest
    @Autowired
    constructor(
        private val jdbc: JdbcTemplate,
        private val passwords: PasswordHasher,
        private val mvc: MockMvc,
        private val json: ObjectMapper,
        private val mail: CapturedVerificationEmail,
        private val dispatcher: DispatchPushNotificationsUseCase,
        private val transport: CapturePush,
        private val sendUseCase: SendMessageUseCase,
        private val transactions: PlatformTransactionManager,
    ) {
        companion object {
            @JvmStatic @DynamicPropertySource
            fun properties(r: DynamicPropertyRegistry) {
                r.add("spring.datasource.url") { System.getenv("AUTH_TEST_DATABASE_URL") }
                r.add("spring.datasource.username") { System.getenv("AUTH_TEST_DATABASE_USERNAME") }
                r.add("spring.datasource.password") { System.getenv("AUTH_TEST_DATABASE_PASSWORD") }
                r.add("authentication.access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 1 }) }
                r.add("authentication.guest-access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 2 }) }
                r.add("reservation.guest-access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 2 }) }
                r.add("authentication.secret-pepper") { Base64.getEncoder().encodeToString(ByteArray(32) { 3 }) }
                r.add("reservation.guest-app-url") { "https://guest.example.test/stay" }
                r.add("task.deadlines.enabled") { "false" }
                r.add("communication.runtime.scheduling-enabled") { "false" }
                r.add("notification.runtime.scheduling-enabled") { "false" }
                r.add("staff.work-shift.expiry-enabled") { "false" }
            }
        }

        class CapturePush : AndroidPushTransport {
            val sent = CopyOnWriteArrayList<Pair<Notification, PushDevice>>()

            override fun send(
                intent: Notification,
                device: PushDevice,
            ): PushSendOutcome {
                sent.add(intent to device)
                return PushSendOutcome(true, "provider-test-message")
            }
        }

        @TestConfiguration(proxyBeanMethods = false)
        class Adapters {
            @Bean @Primary
            fun channelNotificationClock(): Clock = Clock.fixed(Instant.parse("2026-09-11T00:00:00Z"), ZoneOffset.UTC)

            @Bean @Primary
            fun channelNotificationPush() = CapturePush()

            // Dispatch explicitly so tests can revoke membership between commit and delivery.
            @Bean @Primary
            fun channelNotificationWakeup(): PushWakeup = PushWakeup { }
        }

        private val scope = "cn-hotel"
        private val base = "/api/communication/accommodations/$scope/channels/cn-channel"
        private val inbox = "/api/notification/accommodations/$scope/notifications"
        private val tokens = mutableMapOf<String, String>()

        private fun call(
            request: MockHttpServletRequestBuilder,
            actor: String? = "sender",
            body: Any? = null,
            expected: Int = 200,
        ): JsonNode {
            if (actor != null) request.header("Authorization", "Bearer " + tokens.getValue(actor))
            if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(body))
            val response = mvc.perform(request).andReturn().response
            assertEquals(expected, response.status, response.contentAsString)
            return if (response.contentAsString.isBlank()) json.nullNode() else json.readTree(response.contentAsString)
        }

        private fun join(actor: String) = call(post("$base/membership/join"), actor)

        private fun send(key: String = "client-1") =
            call(
                post("$base/messages"),
                body =
                    mapOf(
                        "clientMessageId" to key,
                        "body" to "Fresh towels ready",
                    ),
            )

        private fun count(table: String) = jdbc.queryForObject("select count(*) from $table", Int::class.java)!!

        private fun makeOrdinaryStaff(id: String) {
            jdbc.update("update authorization_staff_roles set role_code='housekeeper' where staff_id=?", id)
            jdbc.update(
                "insert into staff_work_shifts(id,accommodation_id,staff_id,started_at," +
                    "expected_end_at,created_at,updated_at) values(?,?,?," +
                    "'2026-09-10T23:00:00Z','2026-09-11T08:00:00Z',now(),now())",
                "cn-shift-$id",
                scope,
                id,
            )
        }

        @BeforeEach fun seed() {
            transport.sent.clear()
            tokens.clear()
            jdbc.execute("truncate accommodation_owner,auth_refresh_sessions,auth_challenges cascade")
            val hash = passwords.passwordHash("correct-password-123")
            jdbc.update(
                "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at," +
                    "updated_at) values('cn-owner',?,?,'Owner',true,now(),now())",
                "cn-owner@example.test",
                LoginIdentityFixture.forEmail(jdbc, "cn-owner@example.test", hash),
            )
            jdbc.update(
                "insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) " +
                    "values(?,'cn-owner','Hotel','CN','hotel','active','EXTERNAL',now(),now())",
                scope,
            )
            for (id in listOf("sender", "recipient", "outsider")) {
                jdbc.update(
                    "insert into accommodation_staffs(id,accommodation_id,email,name,is_active,created_at," +
                        "updated_at) values(?,?,?, ?,true,now(),now())",
                    id,
                    scope,
                    "$id@example.test",
                    "Name $id",
                )
                jdbc.update(
                    "insert into auth_staff_credentials(staff_id,accommodation_id,login_identity_id," +
                        "created_at,updated_at) values(?,?,?,now(),now())",
                    id,
                    scope,
                    LoginIdentityFixture.forStaff(jdbc, id, hash),
                )
                jdbc.update(
                    "insert into authorization_staff_access(staff_id,accommodation_id,revision,created_at," +
                        "updated_at) values(?,?,1,now(),now())",
                    id,
                    scope,
                )
                jdbc.update("insert into authorization_staff_roles(staff_id,accommodation_id,role_code) values(?,?,'manager')", id, scope)
                jdbc.update(
                    "insert into authorization_staff_permissions(staff_id,accommodation_id," +
                        "permission_code) select ?,?,code from authorization_permissions where code like " +
                        "'communication.%'",
                    id,
                    scope,
                )
                val email = "$id@example.test"
                val credentials =
                    mapOf(
                        "type" to "STAFF",
                        "email" to email,
                        "password" to "correct-password-123",
                        "accommodationId" to scope,
                    )
                com.diid.stayflow.subscription.SubscribedPropertyFixture
                    .assignExisting(jdbc)
                val challenge = call(post("/api/authentication/otp/request"), null, credentials)["challengeId"].asText()
                val login =
                    call(post("/api/authentication/otp/verify"), null, mapOf("challengeId" to challenge, "code" to mail.code(email)))
                tokens[id] = login["accessToken"].asText()
                call(
                    put("/api/notification/accommodations/$scope/push/devices/android-$id"),
                    id,
                    mapOf("token" to "synthetic-registration-token-$id-0123456789"),
                )
            }
            jdbc.update(
                "insert into communication_channels(id,accommodation_id,name,created_at,updated_at) " +
                    "values('cn-channel',?,'Operations',now(),now())",
                scope,
            )
        }

        @Test fun `HTTP inbox and channel distinguish off duty and resume after shift starts`() {
            jdbc.update("update authorization_staff_roles set role_code='housekeeper' where staff_id='sender'")
            for (path in listOf(inbox, "$inbox/unread-count", "/api/communication/accommodations/$scope/channels")) {
                assertEquals("WORK_SHIFT_REQUIRED", call(get(path), expected = 403)["code"].asText())
            }
            // Managers remain exempt, but another tenant is still inaccessible.
            call(get(inbox), "recipient")
            assertEquals("NOTIFICATION_NOT_FOUND", call(get(inbox.replace(scope, "foreign-hotel")), expected = 404)["code"].asText())
            makeOrdinaryStaff("sender")
            call(get(inbox))
            call(get("$inbox/unread-count"))
            call(get("/api/communication/accommodations/$scope/channels"))
            jdbc.update("update staff_work_shifts set ended_at='2026-09-11T00:00:00Z' where staff_id='sender'")
            assertEquals("WORK_SHIFT_REQUIRED", call(get(inbox), expected = 403)["code"].asText())
            assertEquals(
                "WORK_SHIFT_REQUIRED",
                call(get("/api/communication/accommodations/$scope/channels"), expected = 403)["code"].asText(),
            )
        }

        @Test fun `HTTP join send retry inbox and dispatch address only joined recipient`() {
            join("sender")
            join("recipient")
            join("recipient")
            val message = send()
            assertEquals(message["id"], send()["id"])
            assertEquals(1, count("communication_messages"))
            assertEquals(1, count("notifications"))
            assertEquals("recipient", jdbc.queryForObject("select staff_id from notifications", String::class.java))
            assertNull(jdbc.queryForObject("select request_id from notifications", String::class.java))
            assertEquals("cn-channel", jdbc.queryForObject("select channel_id from notifications", String::class.java))
            assertEquals(message["id"].asText(), jdbc.queryForObject("select message_id from notifications", String::class.java))
            val id = jdbc.queryForObject("select id from notifications", String::class.java)!!
            call(post("$inbox/$id/read"), "outsider", expected = 404)
            call(post("$inbox/$id/read"), "recipient")
            dispatcher.execute()
            dispatcher.execute()
            assertEquals(1, transport.sent.size)
            assertEquals(
                "recipient",
                transport.sent
                    .single()
                    .second.recipientId,
            )
            assertEquals(
                "CHANNEL_MESSAGE",
                transport.sent
                    .single()
                    .first.kind,
            )
            assertEquals(
                "Name sender",
                transport.sent
                    .single()
                    .first.title,
            )
            assertEquals(
                "Fresh towels ready",
                transport.sent
                    .single()
                    .first.body,
            )
            assertEquals("SENT", jdbc.queryForObject("select status from notification_push_deliveries", String::class.java))
            assertNotNull(jdbc.queryForObject("select read_at from notifications", java.sql.Timestamp::class.java))
        }

        @Test fun `leaving before send excludes recipient and leaving before dispatch cancels queued push`() {
            join("recipient")
            call(post("$base/membership/leave"), "recipient")
            send("while-left")
            assertEquals(0, count("notifications"))
            join("recipient")
            send("after-rejoin")
            call(post("$base/membership/leave"), "recipient")
            dispatcher.execute()
            assertTrue(transport.sent.isEmpty())
            assertEquals("CANCELLED", jdbc.queryForObject("select push_status from notifications", String::class.java))
        }

        @Test fun `current read permission and staff activity are rechecked before provider call`() {
            makeOrdinaryStaff("recipient")
            join("recipient")
            send()
            jdbc.update(
                "delete from authorization_staff_permissions where staff_id='recipient' and permission_code='communication.channel.read'",
            )
            dispatcher.execute()
            assertTrue(transport.sent.isEmpty())
            assertEquals("CANCELLED", jdbc.queryForObject("select push_status from notifications", String::class.java))
            jdbc.update("insert into authorization_staff_permissions values('recipient',?,'communication.channel.read')", scope)
            send("second")
            jdbc.update("update accommodation_staffs set is_active=false where id='recipient'")
            dispatcher.execute()
            assertTrue(transport.sent.isEmpty())
            assertEquals(2, jdbc.queryForObject("select count(*) from notifications where push_status='CANCELLED'", Int::class.java))
        }

        @Test fun `Manager read authority survives grant removal and role loss revokes pending delivery`() {
            join("recipient")
            jdbc.update(
                "delete from authorization_staff_permissions where staff_id='recipient' and permission_code='communication.channel.read'",
            )
            assertTrue(call(get("$base/membership"), "recipient")["joined"].asBoolean())
            send("manager-without-explicit-grant")
            dispatcher.execute()
            assertTrue(transport.sent.isNotEmpty())
            transport.sent.clear()
            send("pending-before-role-loss")
            makeOrdinaryStaff("recipient")
            dispatcher.execute()
            assertTrue(transport.sent.isEmpty())
            assertEquals(1, jdbc.queryForObject("select count(*) from notifications where push_status='CANCELLED'", Int::class.java))
            call(post("$base/membership/join"), "recipient", expected = 403)
        }

        @Test fun `archived channel cancels pending notification and refuses new membership`() {
            join("recipient")
            send()
            call(post("$base/archive"))
            dispatcher.execute()
            assertTrue(transport.sent.isEmpty())
            assertEquals("CANCELLED", jdbc.queryForObject("select push_status from notifications", String::class.java))
            call(post("$base/membership/join"), "outsider", expected = 409)
        }

        @Test fun `outer transaction rollback removes message and notification together`() {
            join("recipient")
            TransactionTemplate(transactions).executeWithoutResult { status ->
                sendUseCase.execute(
                    SendMessageCommand(
                        CommunicationActorInput("STAFF", "sender", scope),
                        scope,
                        "cn-channel",
                        "rollback",
                        "Rollback message",
                    ),
                )
                assertEquals(1, count("notifications"))
                status.setRollbackOnly()
            }
            assertEquals(0, count("notifications"))
            assertEquals(0, count("communication_messages"))
            dispatcher.execute()
            assertTrue(transport.sent.isEmpty())
        }

        @Test fun `membership endpoints enforce identity scope and read capability`() {
            makeOrdinaryStaff("recipient")
            makeOrdinaryStaff("outsider")
            call(post("$base/membership/join"), null, expected = 401)
            call(post("/api/communication/accommodations/foreign/channels/cn-channel/membership/join"), expected = 404)
            assertFalse(call(get("$base/membership"), "recipient")["joined"].asBoolean())
            join("recipient")
            assertTrue(call(get("$base/membership"), "recipient")["joined"].asBoolean())
            jdbc.update(
                "delete from authorization_staff_permissions where staff_id='outsider' and permission_code='communication.channel.read'",
            )
            call(post("$base/membership/join"), "outsider", expected = 403)
            jdbc.update(
                "delete from authorization_staff_permissions where staff_id='recipient' and permission_code='communication.channel.read'",
            )
            call(post("$base/membership/leave"), "recipient")
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from communication_channel_memberships where staff_id='recipient' and left_at is null",
                    Int::class.java,
                ),
            )
        }
    }
