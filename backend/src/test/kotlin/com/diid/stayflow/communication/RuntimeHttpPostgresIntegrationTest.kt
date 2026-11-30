package com.diid.stayflow.communication

import com.diid.stayflow.authentication.LoginIdentityFixture
import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.communication.application.port.outbound.VoiceMedia
import com.diid.stayflow.communication.application.port.outbound.VoiceProviderCredentials
import com.diid.stayflow.communication.domain.model.VoiceSession
import com.diid.stayflow.shared.testing.CapturedVerificationEmail
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.junit.jupiter.api.Assertions
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNull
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
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.Base64

@SpringBootTest @AutoConfigureMockMvc
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
@Import(RuntimeHttpPostgresIntegrationTest.TestAdapters::class, CapturedVerificationEmail.Adapters::class)
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@org.junit.jupiter.api.Tag("integration")
class RuntimeHttpPostgresIntegrationTest
    @Autowired
    constructor(
        private val jdbc: JdbcTemplate,
        private val passwords: PasswordHasher,
        private val mvc: MockMvc,
        private val json: ObjectMapper,
        private val mail: CapturedVerificationEmail,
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
                r.add("staff.work-shift.expiry-enabled") { "false" }
            }
        }

        @TestConfiguration(proxyBeanMethods = false)
        class TestAdapters {
            @Bean @Primary
            fun runtimeTestClock(): Clock = Clock.fixed(Instant.parse("2026-09-07T00:00:00Z"), ZoneOffset.UTC)

            @Bean @Primary
            fun runtimeTestPtt(): com.diid.stayflow.communication.application.port.outbound.PttPushTransport =
                object : com.diid.stayflow.communication.application.port.outbound.PttPushTransport {
                    override fun available() = true

                    override fun send(
                        devices: List<com.diid.stayflow.communication.domain.model.PttDevice>,
                        speakerName: String,
                        participantIdentity: String,
                        wakeId: String,
                    ) = devices.associate {
                        it.deliveryId to
                            com.diid.stayflow.communication.application.port.outbound
                                .PttSendResult(false)
                    }
                }

            @Bean @Primary
            fun runtimeTestVoice(): VoiceMedia =
                object : VoiceMedia {
                    override fun requireAvailable() {}

                    override fun issue(session: VoiceSession) =
                        VoiceProviderCredentials(
                            "wss://voice.example.test",
                            session.channelId,
                            session.providerIdentity,
                            "test-provider-token",
                            session.tokenExpiresAt,
                        )

                    override fun participants(channelId: String) = emptySet<String>()

                    override fun remove(
                        channelId: String,
                        identity: String,
                    ) {}
                }
        }

        private val base = "/api/communication/accommodations/runtime-hotel"
        private lateinit var staff: String
        private lateinit var outsider: String
        private lateinit var guest: String

        private fun call(
            request: MockHttpServletRequestBuilder,
            token: String? = staff,
            body: Any? = null,
            expected: Int = 200,
        ): JsonNode {
            if (token != null) request.header("Authorization", "Bearer " + token)
            if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(body))
            val response = mvc.perform(request).andReturn().response
            assertEquals(expected, response.status, response.contentAsString)
            return if (response.contentAsString.isBlank()) json.nullNode() else json.readTree(response.contentAsString)
        }

        private fun login(
            id: String,
            type: String = "STAFF",
        ): String {
            val email = "$id@example.test"
            val scope = if (type == "STAFF") "runtime-hotel" else null
            val credentials = mapOf("type" to type, "email" to email, "password" to "correct-password-123", "accommodationId" to scope)
            val challenge = call(post("/api/authentication/otp/request"), null, credentials)["challengeId"].asText()
            val proof = mapOf("challengeId" to challenge, "code" to mail.code(email))
            return call(post("/api/authentication/otp/verify"), null, proof)["accessToken"].asText()
        }

        @BeforeEach fun seed() {
            jdbc.execute("truncate accommodation_owner,auth_refresh_sessions,auth_challenges cascade")
            val hash = passwords.passwordHash("correct-password-123")
            jdbc.update(
                "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at," +
                    "updated_at) values('runtime-owner',?,?,'Owner',true,now()," +
                    "now())",
                "runtime-owner@example.test",
                LoginIdentityFixture.forEmail(jdbc, "runtime-owner@example.test", hash),
            )
            jdbc.update(
                "insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) " +
                    "values('runtime-hotel','runtime-owner','Runtime','RT','hotel','active','EXTERNAL',now(),now())",
            )
            for (id in listOf("runtime-staff", "runtime-outsider")) {
                jdbc.update(
                    "insert into accommodation_staffs(id,accommodation_id,email,name,is_active,created_at," +
                        "updated_at) values(?,'runtime-hotel',?,'Staff',true,now(),now())",
                    id,
                    "$id@example.test",
                )
                jdbc.update(
                    "insert into auth_staff_credentials(staff_id,accommodation_id,login_identity_id," +
                        "created_at,updated_at) values(?,'runtime-hotel',?,now(),now())",
                    id,
                    LoginIdentityFixture.forStaff(jdbc, id, hash),
                )
                jdbc.update(
                    "insert into authorization_staff_access(staff_id,accommodation_id,revision,created_at," +
                        "updated_at) values(?,'runtime-hotel',1,now(),now())",
                    id,
                )
                jdbc.update(
                    "insert into authorization_staff_roles(staff_id,accommodation_id,role_code) values(?,'runtime-hotel','manager')",
                    id,
                )
                jdbc.update(
                    "insert into authorization_staff_permissions(staff_id,accommodation_id," +
                        "permission_code) select ?,'runtime-hotel',code from authorization_permissions where " +
                        "code like 'communication.%'",
                    id,
                )
            }
            jdbc.update(
                "insert into floors(id,accommodation_id,code,name,created_at,updated_at) " +
                    "values('runtime-floor','runtime-hotel','1','Floor',now(),now())",
            )
            jdbc.update(
                "insert into room_statuses(id,accommodation_id,code,name,created_at,updated_at) " +
                    "values('runtime-status','runtime-hotel','READY','Ready',now(),now())",
            )
            jdbc.update(
                "insert into room_types(id,accommodation_id,code,name,standard_adult," +
                    "standard_children,max_adult,max_children,created_at,updated_at) " +
                    "values('runtime-type','runtime-hotel','DOUBLE','Double',2,0,2,1,now(),now())",
            )
            jdbc.update(
                "insert into rooms(id,accommodation_id,code,room_type_id,floor_id,room_status_id," +
                    "created_at,updated_at) values('runtime-room','runtime-hotel','101','runtime-type'," +
                    "'runtime-floor','runtime-status',now(),now())",
            )
            jdbc.update(
                "insert into reservations(stay_kind,id,room_id,expires_at,accommodation_id,code) select 'GUEST_QR'," +
                    "'runtime-stay', id, '2026-09-07T02:00:00Z', accommodation_id, 'TEST0001' from rooms " +
                    "where id = 'runtime-room'",
            )
            jdbc.update(
                "insert into requests(id,accommodation_id,room_id,reservation_id,category,content," +
                    "status,origin,owner_staff_id,created_at,updated_at) values('runtime-task'," +
                    "'runtime-hotel','runtime-room','runtime-stay','supplies','Towels','claimed','manual'," +
                    "'runtime-staff',now(),now())",
            )
            jdbc.update(
                "insert into communication_channels(id,accommodation_id,name,created_at,updated_at) " +
                    "values('runtime-channel','runtime-hotel','Internal',now(),now())",
            )
            jdbc.update(
                "insert into communication_channels(id,accommodation_id,request_id,name,created_at," +
                    "updated_at) values('runtime-task-chat','runtime-hotel','runtime-task','Request'," +
                    "now(),now())",
            )
            com.diid.stayflow.subscription.SubscribedPropertyFixture
                .assignExisting(jdbc)
            staff = login("runtime-staff")
            outsider = login("runtime-outsider")
            guest =
                call(
                    post("/api/booking/accommodations/runtime-hotel/reservations/runtime-stay/qr"),
                    login("runtime-owner", "OWNER"),
                )["accessToken"].asText()
        }

        @Test fun `PTT registration and readiness stay scoped while media lease can end independently`() {
            for (id in listOf("runtime-staff", "runtime-outsider")) {
                jdbc.update(
                    "insert into staff_work_shifts(id,accommodation_id,staff_id,started_at," +
                        "expected_end_at,created_at,updated_at) values(?,'runtime-hotel',?," +
                        "'2026-09-07T00:00:00Z','2026-09-07T08:00:00Z',now(),now())",
                    "shift-$id",
                    id,
                )
            }
            val path = "$base/channels/runtime-channel/voice"
            call(post("$path/open"))
            val joined = call(post("$path/sessions"))
            assertTrue(joined["backgroundPttSupported"].asBoolean())
            val uuid =
                com.diid.stayflow.communication.domain.model.PttDevice
                    .uuid("runtime-hotel", "runtime-channel")
            val registration = mapOf("channelUuid" to uuid, "token" to "ab".repeat(32))
            call(put("$path/ptt/devices/ios-device"), staff, registration)
            val wake =
                java.util.UUID
                    .randomUUID()
                    .toString()
            call(post("$path/ptt/devices/ios-device/ready?wakeId=$wake"), staff)
            assertTrue(
                jdbc.queryForObject(
                    "SELECT wake_receipts ?? ? FROM communication_ptt_devices " +
                        "WHERE staff_id='runtime-staff' AND device_id='ios-device'",
                    Boolean::class.java,
                    wake,
                )!!,
            )
            // Another authenticated staff cannot acknowledge this installation.
            val otherWake =
                java.util.UUID
                    .randomUUID()
                    .toString()
            call(post("$path/ptt/devices/ios-device/ready?wakeId=$otherWake"), outsider)
            assertEquals(
                1,
                jdbc.queryForObject(
                    "SELECT (SELECT count(*) FROM jsonb_object_keys(wake_receipts)) " +
                        "FROM communication_ptt_devices WHERE staff_id='runtime-staff'",
                    Int::class.java,
                ),
            )
            call(post("$path/sessions/${joined["session"]["id"].asText()}/leave"))
            assertTrue(
                jdbc.queryForObject(
                    "SELECT is_active FROM communication_ptt_devices WHERE staff_id='runtime-staff'",
                    Boolean::class.java,
                )!!,
            )
            call(delete("$path/ptt/devices/ios-device"))
            assertFalse(
                jdbc.queryForObject(
                    "SELECT is_active FROM communication_ptt_devices WHERE staff_id='runtime-staff'",
                    Boolean::class.java,
                )!!,
            )
        }

        @Test fun `real security and HTTP DTOs cover voice lifecycle and independent staff sessions`() {
            val path = "$base/channels/runtime-channel/voice"
            call(post("$path/open"), null, expected = 401)
            call(post("$path/open"))
            call(post("$path/open"))
            val a = call(post("$path/sessions"))
            val b = call(post("$path/sessions"), outsider)
            assertEquals("runtime-staff", a["session"]["staffId"].asText())
            assertFalse(a.has("providerSecret"))
            assertEquals(60, a["leaseSeconds"].asInt())
            val id = a["session"]["id"].asText()
            assertNotEquals(id, b["session"]["id"].asText())
            call(post("$path/sessions/$id/heartbeat"))
            call(post("$path/sessions/$id/heartbeat"), outsider, expected = 404)
            assertEquals(2, call(get("$path/sessions")).size())
            call(post("$path/sessions/$id/leave"))
            call(post("$path/sessions/$id/heartbeat"), expected = 409)
            call(post("$path/close"))
            call(post("$path/sessions"), expected = 409)
            assertEquals(0, jdbc.queryForObject("select count(*) from voice_sessions where left_at is null", Int::class.java))
            assertEquals(
                2,
                jdbc.queryForObject(
                    "select count(*) from staff_activities where action in ('communication.voice.open','communication.voice.close')",
                    Int::class.java,
                ),
            )
        }

        @Test fun `leave takes the reason a client gives in the query and refuses one only the server may record`() {
            val path = "$base/channels/runtime-channel/voice"
            call(post("$path/open"))
            val abandoned = call(post("$path/sessions"))["session"]["id"].asText()
            val normal = call(post("$path/sessions"), outsider)["session"]["id"].asText()
            for (reason in listOf("ACCESS_REVOKED", "LEASE_EXPIRED", "VOICE_CLOSED", "NOPE")) {
                val refused = call(post("$path/sessions/$abandoned/leave?reason=$reason"), expected = 400)
                assertEquals("COMMUNICATION_INVALID_INPUT", refused["code"].asText(), reason)
                assertEquals("reason", refused["params"]["field"].asText(), reason)
            }
            assertEquals(
                null,
                jdbc.queryForObject("select left_at from voice_sessions where id=?", java.sql.Timestamp::class.java, abandoned),
            )
            call(post("$path/sessions/$abandoned/leave?reason=CONNECT_TIMEOUT"))
            call(post("$path/sessions/$normal/leave"), outsider)
            val reasons =
                jdbc
                    .queryForList("select id, end_reason from voice_sessions")
                    .associate { it["id"] as String to it["end_reason"] as String? }
            assertEquals(mapOf(abandoned to "CONNECT_TIMEOUT", normal to "LEFT"), reasons)
        }

        @Test fun `participants are distinct active staff with scoped names and lease expiry preserves history`() {
            val path = "$base/channels/runtime-channel/voice"
            assertEquals(0, call(get("$path/participants"))["count"].asInt())
            jdbc.update("update accommodation_staffs set name='Mai Reception' where id='runtime-staff'")
            jdbc.update("update accommodation_staffs set name='An Manager' where id='runtime-outsider'")
            call(post("$path/open"))
            val joined = call(post("$path/sessions"))
            call(post("$path/sessions"))
            val other = call(post("$path/sessions"), outsider)
            val roster = call(get("$path/participants"))
            assertEquals(2, roster["count"].asInt())
            assertEquals(listOf("runtime-outsider", "runtime-staff"), roster["participants"].map { it["staffId"].asText() })
            assertEquals(listOf("An Manager", "Mai Reception"), roster["participants"].map { it["name"].asText() })
            assertEquals(setOf("staffId", "name", "ownerId"), roster["participants"][0].fieldNames().asSequence().toSet())
            assertTrue(roster["participants"].all { it["ownerId"].isNull })
            val sessionId = joined["session"]["id"].asText()
            call(post("$path/sessions/$sessionId/leave"))
            assertEquals(1, call(get("$path/participants"))["count"].asInt())
            val otherId = other["session"]["id"].asText()
            jdbc.update(
                "update voice_sessions set joined_at='2026-09-06T23:59:00Z',last_seen_at='2026-09-06T23:59:00Z' where id=?",
                otherId,
            )
            assertEquals(0, call(get("$path/participants"))["count"].asInt())
            assertEquals(2, call(get("$path/sessions")).size())
            org.junit.jupiter.api.Assertions.assertNull(
                jdbc.queryForObject("select left_at from voice_sessions where id=?", java.sql.Timestamp::class.java, otherId),
            )
        }

        private fun startRuntimeShift(id: String) {
            jdbc.update(
                "insert into staff_work_shifts(id,accommodation_id,staff_id,started_at," +
                    "expected_end_at,created_at,updated_at) values(?,'runtime-hotel',?," +
                    "'2026-09-07T00:00:00Z','2026-09-07T08:00:00Z',now(),now())",
                "shift-$id",
                id,
            )
        }

        private fun makeOrdinaryStaff(id: String) {
            jdbc.update("update authorization_staff_roles set role_code='receptionist' where staff_id=?", id)
            startRuntimeShift(id)
        }

        @Test fun `participants use history viewer permissions and omit revoked ordinary staff without mutating sessions`() {
            makeOrdinaryStaff("runtime-staff")
            makeOrdinaryStaff("runtime-outsider")
            val path = "$base/channels/runtime-channel/voice"
            call(get("$path/participants"), null, expected = 401)
            call(get("$path/participants"), guest, expected = 403)
            call(get("$base/channels/runtime-task-chat/voice/participants"), staff, expected = 403)
            call(get("/api/communication/accommodations/foreign/channels/runtime-channel/voice/participants"), staff, expected = 404)
            call(post("$path/open"))
            call(post("$path/sessions"), outsider)
            jdbc.update("update accommodation_staffs set is_active=false where id='runtime-outsider'")
            assertEquals(0, call(get("$path/participants"))["count"].asInt())
            jdbc.update("update accommodation_staffs set is_active=true where id='runtime-outsider'")
            assertEquals(1, call(get("$path/participants"))["count"].asInt())
            jdbc.update(
                "delete from authorization_staff_permissions where staff_id='runtime-outsider' and " +
                    "permission_code='communication.voice.use'",
            )
            assertEquals(0, call(get("$path/participants"))["count"].asInt())
            assertEquals(1, jdbc.queryForObject("select count(*) from voice_sessions where left_at is null", Int::class.java))
            jdbc.update(
                "delete from authorization_staff_permissions where staff_id='runtime-staff' and permission_code='communication.voice.use'",
            )
            assertEquals(0, call(get("$path/participants"))["count"].asInt())
            jdbc.update(
                "delete from authorization_staff_permissions where staff_id='runtime-staff' and " +
                    "permission_code='communication.channel.read'",
            )
            call(get("$path/participants"), staff, expected = 403)
        }

        @Test fun `manager participant and viewer authority survives grant removal but role loss revokes it without ending sessions`() {
            val path = "$base/channels/runtime-channel/voice"
            startRuntimeShift("runtime-staff")
            startRuntimeShift("runtime-outsider")
            call(post("$path/open"))
            call(post("$path/sessions"), outsider)
            jdbc.update(
                "delete from authorization_staff_permissions where staff_id='runtime-outsider' and " +
                    "permission_code='communication.voice.use'",
            )
            jdbc.update(
                "delete from authorization_staff_permissions where staff_id='runtime-staff' and permission_code='communication.channel.read'",
            )
            assertEquals(1, call(get("$path/participants"))["count"].asInt())
            jdbc.update("update authorization_staff_roles set role_code='receptionist' where staff_id='runtime-outsider'")
            assertEquals(0, call(get("$path/participants"))["count"].asInt())
            assertEquals(1, jdbc.queryForObject("select count(*) from voice_sessions where left_at is null", Int::class.java))
            jdbc.update("update authorization_staff_roles set role_code='receptionist' where staff_id='runtime-staff'")
            call(get("$path/participants"), staff, expected = 403)
            assertEquals(1, jdbc.queryForObject("select count(*) from voice_sessions where left_at is null", Int::class.java))
        }

        @Test fun `manager voice authority survives grant removal and the same token loses it after demotion`() {
            val path = "$base/channels/runtime-channel/voice"
            startRuntimeShift("runtime-staff")
            jdbc.update(
                "delete from authorization_staff_permissions where staff_id='runtime-staff' and permission_code='communication.voice.use'",
            )
            call(post("$path/open"))
            jdbc.update("update authorization_staff_roles set role_code='receptionist' where staff_id='runtime-staff'")
            call(post("$path/open"), staff, expected = 403)
        }

        @Test fun `task voice and revoked explicit grant are denied by current authorization`() {
            call(post("$base/channels/runtime-task-chat/voice/open"), guest, expected = 403)
            call(post("$base/channels/runtime-task-chat/voice/open"), staff, expected = 403)
            makeOrdinaryStaff("runtime-staff")
            jdbc.update(
                "delete from authorization_staff_permissions where staff_id='runtime-staff' and permission_code='communication.voice.use'",
            )
            call(post("$base/channels/runtime-channel/voice/open"), staff, expected = 403)
        }

        @Test fun `push registry is authenticated staff scoped and token is absent from HTTP response`() {
            val body = mapOf("token" to "synthetic-registration-token-0123456789")
            val result = call(put("$base/push/devices/android-one"), body = body)
            assertEquals(setOf("id", "deviceId", "active", "language"), result.fieldNames().asSequence().toSet())
            assertEquals("vi", result["language"].asText())
            assertEquals("ko", call(put("$base/push/devices/android-one"), body = body + ("language" to "ko"))["language"].asText())
            assertEquals("ko", call(put("$base/push/devices/android-one"), body = body)["language"].asText())
            val unsupported = call(put("$base/push/devices/android-one"), body = body + ("language" to "fr"), expected = 400)
            assertEquals("NOTIFICATION_INVALID_INPUT", unsupported["code"].asText())
            assertEquals("language", unsupported["params"]["field"].asText())
            assertEquals("ko", jdbc.queryForObject("select language from notification_push_devices", String::class.java))
            call(post("$base/push/devices/android-one/revoke"), outsider)
            assertEquals(true, jdbc.queryForObject("select is_active from notification_push_devices", Boolean::class.java))
            call(post("$base/push/devices/android-one/revoke"))
            assertEquals(false, jdbc.queryForObject("select is_active from notification_push_devices", Boolean::class.java))
            call(put("$base/push/devices/android-two"), guest, body, 403)
            call(put("/api/communication/accommodations/foreign/push/devices/android-two"), staff, body, 404)
        }

        @Test fun `notification inbox is private paginated and reading is independent of delivery`() {
            val inbox = "/api/notification/accommodations/runtime-hotel/notifications"
            for ((id, recipient) in listOf(
                "n-c" to "runtime-staff",
                "n-b" to "runtime-staff",
                "n-a" to "runtime-staff",
                "n-other" to "runtime-outsider",
            )) {
                jdbc.update(
                    """insert into notifications(id,accommodation_id,request_id,staff_id,event_id,kind,title,body,push_status,expires_at,next_attempt_at,created_at)
    values(?,'runtime-hotel','runtime-task',?,?,'TASK_ASSIGNED','Task','Assigned','CANCELLED','2026-09-07T01:00:00Z','2026-09-07T00:00:00Z','2026-09-07T00:00:00Z')""",
                    id,
                    recipient,
                    id,
                )
            }
            call(get(inbox), null, expected = 401)
            call(get(inbox), guest, expected = 403)
            call(get(inbox.replace("runtime-hotel", "foreign")), expected = 404)
            call(get(inbox).param("limit", "0"), expected = 400)
            call(get(inbox).param("cursor", "invalid!"), expected = 400)
            assertEquals(3, call(get("$inbox/unread-count"))["count"].asInt())
            val page = call(get(inbox).param("limit", "2"))
            assertEquals(listOf("n-c", "n-b"), page["items"].map { it["id"].asText() })
            val next = call(get(inbox).param("limit", "2").param("cursor", page["nextCursor"].asText()))
            assertEquals(listOf("n-a"), next["items"].map { it["id"].asText() })
            assertTrue(next["items"][0]["params"].isNull, "rows stored before params existed expose null params")
            jdbc.update("update notifications set params='{\"content\":\"Towels\"}'::jsonb where id='n-c'")
            assertEquals("Towels", call(get(inbox).param("limit", "1"))["items"][0]["params"]["content"].asText())
            call(post("$inbox/n-other/read"), expected = 404)
            call(post("$inbox/n-c/read"))
            call(post("$inbox/n-c/read"))
            assertEquals(2, call(get(inbox).param("unreadOnly", "true"))["items"].size())
            assertEquals(2, call(post("$inbox/read-all"))["updated"].asInt())
            assertEquals(0, call(post("$inbox/read-all"))["updated"].asInt())
            assertEquals(0, call(get("$inbox/unread-count"))["count"].asInt())
            assertEquals(1, call(get("$inbox/unread-count"), outsider)["count"].asInt())
            assertEquals(4, jdbc.queryForObject("select count(*) from notifications where push_status='CANCELLED'", Int::class.java))
            jdbc.update("delete from authorization_staff_roles where staff_id='runtime-staff'")
            // Removing the role removes inbox access, while authentication remains independent of duty.
            call(get(inbox), expected = 403)
            assertTrue(call(get("/api/authentication/me"))["roleCodes"].none { it.asText() == "manager" })
        }
    }
