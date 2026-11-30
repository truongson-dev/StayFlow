package com.diid.stayflow.booking

import com.diid.stayflow.authentication.LoginIdentityFixture
import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.authentication.application.port.outbound.VerificationEmail
import com.diid.stayflow.authentication.domain.model.ChallengePurpose
import com.diid.stayflow.booking.application.command.CloseBookingStayCommand
import com.diid.stayflow.booking.application.command.CloseReservationCommand
import com.diid.stayflow.booking.application.command.ExtendBookingStayCommand
import com.diid.stayflow.booking.application.command.RegisterBookingStayCommand
import com.diid.stayflow.booking.application.command.RegisterReservationCommand
import com.diid.stayflow.booking.application.port.inbound.ActivateDueReservationsUseCase
import com.diid.stayflow.booking.application.port.inbound.CloseBookingStayUseCase
import com.diid.stayflow.booking.application.port.inbound.CloseReservationUseCase
import com.diid.stayflow.booking.application.port.inbound.ExtendBookingStayUseCase
import com.diid.stayflow.booking.application.port.inbound.FinalizeDueReservationsUseCase
import com.diid.stayflow.booking.application.port.inbound.RegisterBookingStayUseCase
import com.diid.stayflow.booking.application.port.inbound.RegisterReservationUseCase
import com.diid.stayflow.booking.application.port.outbound.GuestCredentialUnavailable
import com.diid.stayflow.booking.application.port.outbound.GuestEntryLinks
import com.diid.stayflow.booking.application.port.outbound.ReservationCheckoutTasks
import com.diid.stayflow.booking.application.port.outbound.ReservationCodeGenerator
import com.diid.stayflow.booking.application.port.outbound.ReservationStaffActivity
import com.diid.stayflow.booking.application.result.RegisteredReservationResult
import com.diid.stayflow.booking.application.result.ReservationOperationException
import com.diid.stayflow.booking.application.result.ReservationOperationFailureKind
import com.diid.stayflow.booking.application.result.ReservationResult
import com.diid.stayflow.booking.domain.exception.ReservationFailure
import com.diid.stayflow.booking.domain.exception.ReservationFailureKind
import com.diid.stayflow.booking.domain.model.ReservationActor
import com.diid.stayflow.booking.domain.model.ReservationActorKind
import com.diid.stayflow.staff.fixture.startFixtureDuty
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.nimbusds.jwt.SignedJWT
import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Assertions.fail
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.context.annotation.Primary
import org.springframework.http.MediaType
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.Base64
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

@SpringBootTest
@AutoConfigureMockMvc
@Import(ReservationPostgresIntegrationTest.TestAdapters::class)
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@org.junit.jupiter.api.Tag("integration")
class ReservationPostgresIntegrationTest
    @Autowired
    constructor(
        private val mvc: MockMvc,
        private val json: ObjectMapper,
        private val jdbc: JdbcTemplate,
        private val passwords: PasswordHasher,
        private val clock: TestClock,
        private val mail: TestEmail,
        private val register: RegisterReservationUseCase,
        private val close: CloseReservationUseCase,
        private val finalizeDue: FinalizeDueReservationsUseCase,
        private val checkoutTasks: TestCheckoutTasks,
        private val reconcilePms: com.diid.stayflow.property.application.port.inbound.ReconcilePmsRoomStatusesUseCase,
        private val syncPms: com.diid.stayflow.property.application.port.inbound.SyncPmsRoomsUseCase,
        private val qr: TestQrCodes,
        private val activity: TestActivity,
        private val codes: TestCodes,
        private val activate: ActivateDueReservationsUseCase,
        private val registerBooking: RegisterBookingStayUseCase,
        private val extendBooking: ExtendBookingStayUseCase,
        private val closeBooking: CloseBookingStayUseCase,
        private val transactions: PlatformTransactionManager,
        private val reservations: com.diid.stayflow.booking.domain.port.outbound.ReservationRepository,
    ) {
        companion object {
            @JvmStatic @DynamicPropertySource
            fun properties(registry: DynamicPropertyRegistry) {
                registry.add("reservation.activation.enabled") { false }
                registry.add("spring.datasource.url") { System.getenv("AUTH_TEST_DATABASE_URL") }
                registry.add("spring.datasource.username") { System.getenv("AUTH_TEST_DATABASE_USERNAME") }
                registry.add("spring.datasource.password") { System.getenv("AUTH_TEST_DATABASE_PASSWORD") }
                registry.add("authentication.access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 1 }) }
                registry.add("authentication.guest-access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 2 }) }
                registry.add("reservation.guest-access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 2 }) }
                registry.add("reservation.guest-app-url") { "https://guest.example.test/stay" }
                registry.add("authentication.secret-pepper") { Base64.getEncoder().encodeToString(ByteArray(32) { 3 }) }
            }
        }

        class TestClock : Clock() {
            @Volatile var now = Instant.parse("2026-09-06T12:00:00Z")

            override fun instant() = now

            override fun getZone(): ZoneId = ZoneOffset.UTC

            override fun withZone(zone: ZoneId): Clock = this
        }

        class TestEmail : VerificationEmail {
            val codes = CopyOnWriteArrayList<String>()

            override fun send(
                email: String,
                name: String?,
                purpose: ChallengePurpose,
                code: String,
                expiresAt: Instant,
            ) {
                codes += code
            }
        }

        class TestQrCodes(
            private val delegate: GuestEntryLinks,
        ) : GuestEntryLinks {
            @Volatile var fail = false

            override fun access(accessToken: String): String {
                if (fail) throw GuestCredentialUnavailable()
                return delegate.access(accessToken)
            }

            override fun declaration(accommodationId: String): String = delegate.declaration(accommodationId)
        }

        class TestActivity(
            private val delegate: ReservationStaffActivity,
        ) : ReservationStaffActivity {
            var fail = false

            override fun append(
                actor: ReservationActor,
                accommodationId: String,
                action: String,
                targetType: String,
                targetId: String,
                occurredAt: Instant,
                details: Map<String, String>,
            ) {
                if (fail) {
                    throw ReservationFailure(
                        "STAFF_ACTIVITY_UNAVAILABLE",
                        ReservationFailureKind.UNAVAILABLE,
                        "Simulated activity failure",
                    )
                }
                delegate.append(actor, accommodationId, action, targetType, targetId, occurredAt, details)
            }
        }

        class TestCheckoutTasks(
            private val delegate: ReservationCheckoutTasks,
        ) : ReservationCheckoutTasks {
            @Volatile var failAfterCreate = false

            override fun create(
                accommodationId: String,
                roomId: String,
            ): String {
                val id = delegate.create(accommodationId, roomId)
                if (failAfterCreate) {
                    throw ReservationFailure(
                        "CHECKOUT_TEST_FAILURE",
                        ReservationFailureKind.UNAVAILABLE,
                        "Simulated post-broadcast failure",
                    )
                }
                return id
            }
        }

        class TestCodes : ReservationCodeGenerator {
            var forced = emptyList<String>()
            var calls = 0
            private val random =
                com.diid.stayflow.booking.adapter.outbound.security
                    .SecureReservationCodeGenerator()

            @Synchronized override fun generate(): String = forced.getOrNull(calls++) ?: random.generate()
        }

        @TestConfiguration(proxyBeanMethods = false)
        class TestAdapters {
            @Bean @Primary
            fun checkoutTestTasks(
                @Qualifier("reservationCheckoutTasks") delegate: ReservationCheckoutTasks,
            ) = TestCheckoutTasks(delegate)

            @Bean @Primary
            fun reservationTestCodes() = TestCodes()

            @Bean @Primary
            fun reservationTestClock() = TestClock()

            @Bean @Primary
            fun reservationTestEmail() = TestEmail()

            @Bean @Primary
            fun reservationTestActivity(
                @Qualifier("reservationStaffActivity") delegate: ReservationStaffActivity,
            ) = TestActivity(delegate)

            @Bean @Primary
            fun reservationTestQr(
                @Qualifier("reservationGuestEntryLinks") delegate: GuestEntryLinks,
            ) = TestQrCodes(delegate)
        }

        private lateinit var owner: String
        private lateinit var staff: String
        private val base = "/api/booking/accommodations/hotel-a/reservations"
        private val permissions = listOf("reservation.reservation.read", "reservation.reservation.update", "reservation.qr.generate")

        @BeforeEach fun seed() {
            clock.now = Instant.parse("2026-09-06T12:00:00Z")
            codes.forced = emptyList()
            codes.calls = 0
            checkoutTasks.failAfterCreate = false
            qr.fail = false
            activity.fail = false
            mail.codes.clear()
            jdbc.execute("TRUNCATE accommodation_owner, auth_login_identities, auth_refresh_sessions, auth_challenges CASCADE")
            val hash = passwords.passwordHash("correct-password-123")
            for (suffix in listOf("a", "b")) {
                jdbc.update(
                    "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at," +
                        "updated_at) values (?,?,?, ?,true,now(),now())",
                    "owner-$suffix",
                    "owner-$suffix@example.test",
                    LoginIdentityFixture.forEmail(jdbc, "owner-$suffix@example.test", hash),
                    "Owner",
                )
                jdbc.update(
                    "insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) " +
                        "values (?,?,?,?,'test','active','EXTERNAL',now(),now())",
                    "hotel-$suffix",
                    "owner-$suffix",
                    "Hotel",
                    "H-$suffix",
                )
                jdbc.update(
                    "insert into floors(id,accommodation_id,code,name,created_at,updated_at) values (?,?,'F','Floor',now(),now())",
                    "floor-$suffix",
                    "hotel-$suffix",
                )
                jdbc.update(
                    "insert into room_statuses(id,accommodation_id,code,name,created_at,updated_at) " +
                        "values (?,?,'READY','Status',now(),now())",
                    "status-$suffix",
                    "hotel-$suffix",
                )
                for (code in listOf("OCCUPIED", "DIRTY", "MAINTENANCE")) {
                    jdbc.update(
                        "insert into room_statuses(id,accommodation_id,code,name,created_at,updated_at) values (?,?,?,?,now(),now())",
                        "$code-$suffix",
                        "hotel-$suffix",
                        code,
                        code,
                    )
                }
                jdbc.update(
                    "insert into room_types(id,accommodation_id,code,name,standard_adult," +
                        "standard_children,max_adult,max_children,created_at,updated_at) values (?,?,'T'," +
                        "'Type',1,0,2,0,now(),now())",
                    "type-$suffix",
                    "hotel-$suffix",
                )
                jdbc.update(
                    "insert into rooms(id,accommodation_id,code,name,room_type_id,floor_id,room_status_id," +
                        "created_at,updated_at) values (?,?,'R','R',?,?,?,now(),now())",
                    "room-$suffix",
                    "hotel-$suffix",
                    "type-$suffix",
                    "floor-$suffix",
                    "status-$suffix",
                )
            }
            jdbc.update(
                "insert into accommodation_staffs(id,accommodation_id,email,name,is_active,role_codes," +
                    "permission_codes,created_at,updated_at) values ('staff','hotel-a'," +
                    "'staff@example.test','Staff',true,ARRAY[]::text[],ARRAY[]::text[],now(),now())",
            )
            jdbc.update(
                "insert into auth_staff_credentials(staff_id,accommodation_id,login_identity_id," +
                    "created_at,updated_at) values ('staff','hotel-a',?,now(),now())",
                LoginIdentityFixture.forStaff(jdbc, "staff", hash),
            )
            jdbc.update(
                "insert into authorization_staff_access(staff_id,accommodation_id,revision,created_at," +
                    "updated_at) values ('staff','hotel-a',0,now(),now())",
            )
            jdbc.update(
                "insert into authorization_staff_roles(staff_id,accommodation_id,role_code) values ('staff','hotel-a','receptionist')",
            )
            permissions.forEach { grant(it) }
            com.diid.stayflow.subscription.SubscribedPropertyFixture
                .assignExisting(jdbc)
            owner = login("OWNER", "owner-a@example.test", null)
            staff = login("STAFF", "staff@example.test", "hotel-a")
        }

        private fun grant(code: String) {
            jdbc.update(
                "insert into authorization_staff_permissions(staff_id,accommodation_id,permission_code) values ('staff','hotel-a',?)",
                code,
            )
        }

        private fun response(
            request: MockHttpServletRequestBuilder,
            token: String? = owner,
            body: Any? = null,
        ): MockHttpServletResponse {
            if (token != null) request.header("Authorization", "Bearer $token")
            if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(body))
            return mvc.perform(request).andReturn().response
        }

        private fun call(
            request: MockHttpServletRequestBuilder,
            token: String? = owner,
            body: Any? = null,
            expected: Int = 200,
        ): JsonNode {
            val result = response(request, token, body)
            assertEquals(expected, result.status, "$request: ${result.contentAsString}")
            return if (result.contentAsString.isBlank()) json.nullNode() else json.readTree(result.contentAsString)
        }

        private fun login(
            type: String,
            email: String,
            scope: String?,
        ): String {
            val credentials = mapOf("type" to type, "email" to email, "password" to "correct-password-123", "accommodationId" to scope)
            val challenge = call(post("/api/authentication/otp/request"), null, credentials)["challengeId"].asText()
            val signed = call(post("/api/authentication/otp/verify"), null, mapOf("challengeId" to challenge, "code" to mail.codes.last()))
            val accessToken = signed["accessToken"].asText()
            startFixtureDuty(mvc, json, accessToken)
            return accessToken
        }

        @Test fun `code retry allows the tenth retry and retains UUID credentials`() {
            val existing = stay(60)
            close.execute(
                CloseReservationCommand(ReservationActor(ReservationActorKind.OWNER, "owner-a", null), "hotel-a", existing.reservation.id),
            )
            codes.calls = 0
            codes.forced = List(10) { existing.reservation.code } + "NEW00001"
            val result =
                call(post(base), body = mapOf("roomId" to "room-a", "expiresAt" to clock.now.plusSeconds(7200).toString()), expected = 201)
            assertEquals(11, codes.calls)
            assertEquals("NEW00001", result["reservation"]["code"].asText())
            val id = result["reservation"]["id"].asText()
            assertNotEquals("NEW00001", id)
            assertEquals(id, SignedJWT.parse(result["guestCredential"]["accessToken"].asText()).jwtClaimsSet.subject)
            assertEquals(id, call(get("$base/by-code/new00001"))["id"].asText())
            assertEquals("NEW00001", call(get("$base/$id"))["code"].asText())
            assertEquals(2, jdbc.queryForObject("select count(*) from reservations", Int::class.java))
        }

        // The application clock (the development clock offset included) stamps a new stay, not the database's clock.
        @Test fun `a registered stay is created and updated at the application's time`() {
            val result =
                call(post(base), body = mapOf("roomId" to "room-a", "expiresAt" to clock.now.plusSeconds(7200).toString()), expected = 201)
            val stamps =
                jdbc.queryForMap("select created_at, updated_at from reservations where id = ?", result["reservation"]["id"].asText())
            assertEquals(clock.now, (stamps["created_at"] as java.sql.Timestamp).toInstant())
            assertEquals(clock.now, (stamps["updated_at"] as java.sql.Timestamp).toInstant())
        }

        @Test fun `eleven collisions return unavailable without partial writes`() {
            val existing = stay(60)
            close.execute(
                CloseReservationCommand(ReservationActor(ReservationActorKind.OWNER, "owner-a", null), "hotel-a", existing.reservation.id),
            )
            codes.calls = 0
            codes.forced = List(11) { existing.reservation.code }
            val before = jdbc.queryForObject("select count(*) from staff_activities", Int::class.java)
            val result =
                call(post(base), staff, mapOf("roomId" to "room-a", "expiresAt" to clock.now.plusSeconds(7200).toString()), expected = 503)
            assertEquals("RESERVATION_CODE_UNAVAILABLE", result["code"].asText())
            assertEquals(11, codes.calls)
            assertEquals(1, jdbc.queryForObject("select count(*) from reservations", Int::class.java))
            assertEquals(before, jdbc.queryForObject("select count(*) from staff_activities", Int::class.java))
        }

        @Test fun `concurrent registrations resolve a shared code without duplicate rows`() {
            jdbc.update(
                "insert into rooms(id,accommodation_id,code,room_type_id,floor_id,room_status_id," +
                    "created_at,updated_at) select 'room-a2', accommodation_id, 'R2', room_type_id, " +
                    "floor_id, room_status_id, created_at, updated_at from rooms where id='room-a'",
            )
            codes.forced = listOf("RACE0001", "RACE0001", "RACE0002")
            val gate = CountDownLatch(1)
            val workers = Executors.newFixedThreadPool(2)
            try {
                val results =
                    listOf("room-a", "room-a2").map { room ->
                        workers.submit<RegisteredReservationResult> {
                            gate.await(5, TimeUnit.SECONDS)
                            register.execute(
                                RegisterReservationCommand(
                                    ReservationActor(ReservationActorKind.OWNER, "owner-a", null),
                                    "hotel-a",
                                    room,
                                    clock.now.plusSeconds(7200),
                                ),
                            )
                        }
                    }
                gate.countDown()
                val stays = results.map { it.get(15, TimeUnit.SECONDS).reservation }
                assertEquals(2, stays.map { it.code }.toSet().size)
                assertEquals(3, codes.calls)
                assertEquals(2, jdbc.queryForObject("select count(*) from reservations", Int::class.java))
            } finally {
                workers.shutdownNow()
            }
        }

        @Test fun `guest identity carries only its own reservation hotel name and room code`() {
            jdbc.update("update accommodations set name='Khách sạn A' where id='hotel-a'")
            jdbc.update("update accommodations set name='Khách sạn B' where id='hotel-b'")
            jdbc.update("update rooms set code='B-202' where id='room-b'")
            jdbc.update(
                "insert into rooms(id,accommodation_id,code,room_type_id,floor_id,room_status_id," +
                    "created_at,updated_at) select 'room-a2', accommodation_id, '304', room_type_id, " +
                    "floor_id, room_status_id, created_at, updated_at from rooms where id='room-a'",
            )

            fun guestToken(
                owner: String,
                hotel: String,
                room: String,
            ) = register
                .execute(
                    RegisterReservationCommand(
                        ReservationActor(ReservationActorKind.OWNER, owner, null),
                        hotel,
                        room,
                        clock.now.plusSeconds(7200),
                    ),
                ).guestCredential.accessToken
            val guests =
                mapOf(
                    guestToken("owner-a", "hotel-a", "room-a") to Triple("hotel-a", "Khách sạn A", "R"),
                    guestToken("owner-a", "hotel-a", "room-a2") to Triple("hotel-a", "Khách sạn A", "304"),
                    guestToken("owner-b", "hotel-b", "room-b") to Triple("hotel-b", "Khách sạn B", "B-202"),
                )
            guests.forEach { (token, expected) ->
                val identity = me(token)
                assertEquals("GUEST", identity["type"].asText())
                assertEquals(expected.first, identity["accommodationId"].asText())
                assertEquals(expected.second, identity["accommodationName"].asText())
                assertEquals(expected.third, identity["roomCode"].asText())
            }
            val staffIdentity = me(staff)
            assertTrue(staffIdentity["accommodationName"].isNull)
            assertTrue(staffIdentity["roomCode"].isNull)
            assertTrue(staffIdentity["nativePms"].isNull)
            // Guests still get no property read; the identity is their only view of hotel and room.
            val guest = guests.keys.first()
            call(get("/api/property/accommodations/hotel-a"), guest, expected = 403)
            call(get("/api/property/accommodations/hotel-a/rooms"), guest, expected = 403)
        }

        @Test fun `codes are hotel scoped and lookup enforces read permission and format`() {
            codes.forced = listOf("SAME0001", "SAME0001")
            val a = stay()
            val b =
                register.execute(
                    RegisterReservationCommand(
                        ReservationActor(ReservationActorKind.OWNER, "owner-b", null),
                        "hotel-b",
                        "room-b",
                        clock.now.plusSeconds(7200),
                    ),
                )
            assertEquals(a.reservation.code, b.reservation.code)
            assertEquals(a.reservation.id, call(get("$base/by-code/SAME0001"))["id"].asText())
            call(get("/api/booking/accommodations/hotel-b/reservations/by-code/SAME0001"), expected = 404)
            call(get("$base/by-code/UNKNOWN1"), expected = 404)
            call(get("$base/by-code/SHORT"), expected = 400)
            jdbc.update(
                "delete from authorization_staff_permissions where staff_id='staff' and permission_code='reservation.reservation.read'",
            )
            call(get("$base/by-code/SAME0001"), staff, expected = 403)
            assertThrows(org.springframework.dao.DataIntegrityViolationException::class.java) {
                jdbc.update(
                    "insert into reservations(stay_kind,id,room_id,accommodation_id,code,expires_at) values " +
                        "('GUEST_QR','wrong-scope','room-a','hotel-b','OTHER001',now())",
                )
            }
        }

        private fun checkoutOwner() = ReservationActor(ReservationActorKind.OWNER, "owner-a", null)

        private fun pmsScope() =
            com.diid.stayflow.property.application.command.PmsSyncScope(
                com.diid.stayflow.property.domain.model.PropertyActor(
                    com.diid.stayflow.property.domain.model.PropertyActorKind.OWNER,
                    "owner-a",
                    null,
                ),
                "hotel-a",
            )

        private fun pmsDirty() =
            reconcilePms.execute(
                com.diid.stayflow.property.application.command.ReconcilePmsRoomStatusesCommand(
                    pmsScope(),
                    listOf(
                        com.diid.stayflow.property.application.command
                            .PmsRoomStatusInput("R", "DIRTY"),
                    ),
                ),
            )

        private fun cleanupCount() = jdbc.queryForObject("select count(*) from requests where origin='checkout_finalized'", Int::class.java)

        private fun finalized(id: String) =
            jdbc.queryForObject("select checkout_finalized_at is not null from reservations where id=?", Boolean::class.java, id)

        private fun seedHousekeeper() {
            jdbc.update(
                "insert into accommodation_staffs(id,accommodation_id,email,name,is_active,created_at," +
                    "updated_at) values ('cleaner','hotel-a','cleaner@example.test','Cleaner',true,now()," +
                    "now())",
            )
            jdbc.update(
                "insert into authorization_staff_access(staff_id,accommodation_id,revision,created_at," +
                    "updated_at) values ('cleaner','hotel-a',0,now(),now())",
            )
            jdbc.update(
                "insert into authorization_staff_roles(staff_id,accommodation_id,role_code) values ('cleaner','hotel-a','housekeeper')",
            )
            for (permission in listOf(
                "task.task.claim",
                "task.task.read",
                "task.task.complete",
            )) {
                jdbc.update(
                    "insert into authorization_staff_permissions(staff_id,accommodation_id,permission_code) values ('cleaner','hotel-a',?)",
                    permission,
                )
            }
            jdbc.update(
                "insert into staff_work_shifts(id,accommodation_id,staff_id,started_at," +
                    "expected_end_at,created_at,updated_at) values ('cleaner-shift','hotel-a','cleaner',?," +
                    "?,?,?)",
                java.sql.Timestamp.from(clock.now.minusSeconds(60)),
                java.sql.Timestamp.from(clock.now.plusSeconds(86400)),
                java.sql.Timestamp.from(clock.now),
                java.sql.Timestamp.from(clock.now),
            )
        }

        private fun observedStay(line: String = "line-1") =
            reconcilePms.execute(
                com.diid.stayflow.property.application.command.ReconcilePmsRoomStatusesCommand(
                    pmsScope(),
                    listOf(
                        com.diid.stayflow.property.application.command.PmsRoomStatusInput(
                            "R",
                            "OCCUPIED",
                            com.diid.stayflow.property.application.command
                                .PmsStayInput("account", "booking-$line", line),
                        ),
                    ),
                ),
            )

        @Test fun `same PMS stay cannot duplicate scheduled cleaning after PMS restores occupancy`() {
            seedHousekeeper()
            observedStay()
            val current = stay(60)
            clock.now = clock.now.plusSeconds(60)
            assertEquals(1, finalizeDue.execute())
            assertEquals(1, cleanupCount())
            clock.now = clock.now.plusSeconds(1)
            observedStay()
            assertEquals("OCCUPIED-a", roomStatus())
            pmsDirty()
            assertEquals(1, cleanupCount())
            assertEquals(true, finalized(current.reservation.id))
            assertEquals(1, jdbc.queryForObject("select count(*) from notifications where kind='TASK_AVAILABLE'", Int::class.java))
            clock.now = clock.now.plusSeconds(1)
            observedStay("line-2")
            pmsDirty()
            assertEquals(2, cleanupCount())
            assertEquals(
                2,
                jdbc.queryForObject("select count(*) from reservation_pms_stays where cleaning_task_id is not null", Int::class.java),
            )
        }

        @Test fun `PMS tracked checkout rollback leaves no marker or broadcast and retry creates once`() {
            seedHousekeeper()
            val current = stay()
            observedStay()
            checkoutTasks.failAfterCreate = true
            assertThrows(Exception::class.java) { pmsDirty() }
            assertEquals("OCCUPIED-a", roomStatus())
            assertEquals(false, finalized(current.reservation.id))
            assertEquals(0, cleanupCount())
            assertEquals(
                0,
                jdbc.queryForObject("select count(*) from reservation_pms_stays where cleaning_task_id is not null", Int::class.java),
            )
            checkoutTasks.failAfterCreate = false
            pmsDirty()
            pmsDirty()
            assertEquals(1, cleanupCount())
        }

        @Test fun `early checkout atomically dirties room broadcasts cleanup and repeated sources do nothing`() {
            seedHousekeeper()
            val current = stay()
            close.execute(CloseReservationCommand(checkoutOwner(), "hotel-a", current.reservation.id))
            assertEquals("DIRTY-a", roomStatus())
            assertEquals(1, cleanupCount())
            assertEquals(true, finalized(current.reservation.id))
            val task = jdbc.queryForMap("select status,category,owner_staff_id from requests where origin='checkout_finalized'")
            assertEquals("broadcasted", task["status"])
            assertEquals("house-keeping", task["category"])
            assertNull(task["owner_staff_id"])
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(*) from notifications where staff_id='cleaner' and kind='TASK_AVAILABLE'",
                    Int::class.java,
                ),
            )
            assertEquals(0, jdbc.queryForObject("select count(*) from notifications where staff_id='staff'", Int::class.java))
            close.execute(CloseReservationCommand(checkoutOwner(), "hotel-a", current.reservation.id))
            assertEquals(0, finalizeDue.execute())
            assertTrue(pmsDirty().changed.isEmpty())
            assertEquals(1, cleanupCount())
            me(current.guestCredential.accessToken, 401)
        }

        @Test fun `booking stay registration joins the caller transaction and rolls back with it`() {
            val room = bookingRoom()
            TransactionTemplate(transactions).execute { status ->
                val booked =
                    registerBooking.execute(
                        RegisterBookingStayCommand("hotel-a", "room-a", null, clock.now.plusSeconds(7200), room),
                    )
                assertEquals(room, booked.reservation.id)
                assertEquals("room-a", booked.reservation.roomId)
                assertTrue(booked.guestCredential.accessToken.isNotBlank())
                assertEquals("OCCUPIED-a", roomStatus())
                status.setRollbackOnly()
            }
            assertEquals(1, rows("reservations"))
            assertNull(jdbc.queryForObject("select occupancy_applied_at from reservations where id=?", Instant::class.java, room))
            assertEquals("status-a", roomStatus())
        }

        /** A booking's room awaiting check-in: the only row a booking's stay is ever registered on (T11). */
        private fun bookingRoom(): String {
            com.diid.stayflow.guest.GuestFixtures
                .insert(jdbc, "booker", "hotel-a", "G-1", "Booker")
            jdbc.update(
                "insert into bookings(id,accommodation_id,code,booker_guest_id,source,status,check_in_at,check_out_at," +
                    "created_by_actor_type,created_by_actor_id,created_at,updated_at) " +
                    "values ('booking','hotel-a','BK-1','booker','DIRECT','CONFIRMED',?,?,'OWNER','owner-a',now(),now())",
                java.sql.Timestamp.from(clock.now),
                java.sql.Timestamp.from(clock.now.plusSeconds(7200)),
            )
            jdbc.update(
                "insert into reservations(stay_kind,id,accommodation_id,booking_id,room_id,room_type_id,rate_plan,base_amount," +
                    "room_total,status,code,starts_at,expires_at,created_at,updated_at) " +
                    "values ('BOOKING','booking-room','hotel-a','booking','room-a','type-a','DAY',0,0,'PENDING','BOOKROOM',?,?,now(),now())",
                java.sql.Timestamp.from(clock.now),
                java.sql.Timestamp.from(clock.now.plusSeconds(7200)),
            )
            return "booking-room"
        }

        @Test fun `booking stay extend and close mirror the staff rules and close only once`() {
            seedHousekeeper()
            val room = bookingRoom()
            val booked =
                TransactionTemplate(transactions).execute {
                    registerBooking.execute(RegisterBookingStayCommand("hotel-a", "room-a", null, clock.now.plusSeconds(7200), room))
                }!!
            val later = clock.now.plusSeconds(10800)
            val extended =
                TransactionTemplate(transactions).execute {
                    extendBooking.execute(ExtendBookingStayCommand("hotel-a", booked.reservation.id, later))
                }!!
            assertEquals(later, extended.expiresAt)
            assertEquals(later, storedExpiry(booked.reservation.id))
            val invalid =
                assertThrows(ReservationOperationException::class.java) {
                    extendBooking.execute(ExtendBookingStayCommand("hotel-a", booked.reservation.id, clock.now.minusSeconds(1)))
                }
            assertEquals(ReservationOperationFailureKind.INVALID_INPUT, invalid.kind)
            val foreign =
                assertThrows(ReservationOperationException::class.java) {
                    closeBooking.execute(CloseBookingStayCommand("hotel-b", booked.reservation.id, clock.now))
                }
            assertEquals(ReservationOperationFailureKind.NOT_FOUND, foreign.kind)
            val future =
                assertThrows(ReservationOperationException::class.java) {
                    closeBooking.execute(CloseBookingStayCommand("hotel-a", booked.reservation.id, clock.now.plusSeconds(1)))
                }
            assertEquals(ReservationOperationFailureKind.INVALID_INPUT, future.kind)
            TransactionTemplate(transactions).execute { status ->
                closeBooking.execute(CloseBookingStayCommand("hotel-a", booked.reservation.id, clock.now))
                status.setRollbackOnly()
            }
            assertEquals("OCCUPIED-a", roomStatus())
            assertEquals(0, cleanupCount())
            repeat(2) {
                TransactionTemplate(transactions).execute {
                    closeBooking.execute(CloseBookingStayCommand("hotel-a", booked.reservation.id, clock.now))
                }
            }
            assertEquals("DIRTY-a", roomStatus())
            assertEquals(1, cleanupCount())
            assertEquals(true, finalized(booked.reservation.id))
            me(booked.guestCredential.accessToken, 401)
        }

        @Test fun `scheduled checkout triggers exactly at expiry and keeps future booking untouched`() {
            val current = stay(60)
            val future =
                register.execute(
                    RegisterReservationCommand(
                        checkoutOwner(),
                        "hotel-a",
                        "room-a",
                        clock.now.plusSeconds(7200),
                        clock.now.plusSeconds(3600),
                    ),
                )
            clock.now = clock.now.plusSeconds(59)
            assertEquals(0, finalizeDue.execute())
            clock.now = clock.now.plusSeconds(1)
            assertEquals(1, finalizeDue.execute())
            assertEquals("DIRTY-a", roomStatus())
            assertEquals(1, cleanupCount())
            assertEquals(true, finalized(current.reservation.id))
            assertEquals(false, finalized(future.reservation.id))
            assertEquals(0, finalizeDue.execute())
            assertEquals(1, cleanupCount())
        }

        @Test fun `the expiry job pages only stays that end at expiry, never an overdue stay it leaves in house (T11)`() {
            jdbc.update(
                "insert into reservations(stay_kind,id,accommodation_id,room_id,room_type_id,code,status,starts_at,expires_at," +
                    "checked_in_at,created_at,updated_at) values ('EXTERNAL','overdue','hotel-b','room-b','type-b','OVERDUE1'," +
                    "'IN_HOUSE',?,?,?,now(),now())",
                java.sql.Timestamp.from(clock.now.minusSeconds(7200)),
                java.sql.Timestamp.from(clock.now.minusSeconds(3600)),
                java.sql.Timestamp.from(clock.now.minusSeconds(7200)),
            )
            val current = stay(60)
            clock.now = clock.now.plusSeconds(60)
            // The overdue external stay ends only at its checkout, so it never takes a place in the job's page.
            assertEquals(listOf(current.reservation.id), reservations.checkoutCandidates(clock.now, null, 100).map { it.id })
            assertEquals(1, finalizeDue.execute())
        }

        @Test fun `PMS checkout overrides future expiry and rolls back all writes on broadcast failure`() {
            seedHousekeeper()
            val current = stay()
            checkoutTasks.failAfterCreate = true
            assertThrows(com.diid.stayflow.property.domain.exception.PropertyFailure::class.java) { pmsDirty() }
            assertEquals("OCCUPIED-a", roomStatus())
            assertEquals(current.reservation.expiresAt, storedExpiry(current.reservation.id))
            assertEquals(false, finalized(current.reservation.id))
            assertEquals(0, cleanupCount())
            assertEquals(0, rows("notifications"))
            checkoutTasks.failAfterCreate = false
            assertEquals(1, pmsDirty().changed.size)
            assertEquals(clock.now, storedExpiry(current.reservation.id))
            assertEquals(true, finalized(current.reservation.id))
            assertEquals(1, cleanupCount())
            assertEquals(1, rows("notifications"))
            assertTrue(pmsDirty().changed.isEmpty())
            assertEquals(0, finalizeDue.execute())
            assertEquals(1, cleanupCount())
        }

        @Test fun `PMS external checkout creates cleanup without closing a future reservation`() {
            val future =
                register.execute(
                    RegisterReservationCommand(
                        checkoutOwner(),
                        "hotel-a",
                        "room-a",
                        clock.now.plusSeconds(7200),
                        clock.now.plusSeconds(3600),
                    ),
                )
            jdbc.update("update rooms set room_status_id='OCCUPIED-a' where id='room-a'")
            assertEquals(1, pmsDirty().changed.size)
            assertEquals(1, cleanupCount())
            assertEquals(future.reservation.expiresAt, storedExpiry(future.reservation.id))
            assertEquals(false, finalized(future.reservation.id))
            assertTrue(pmsDirty().changed.isEmpty())
            assertEquals(1, cleanupCount())
            // A new real external occupancy/checkout cycle is a new cleaning task.
            jdbc.update("update rooms set room_status_id='OCCUPIED-a' where id='room-a'")
            pmsDirty()
            assertEquals(2, cleanupCount())
        }

        @Test fun `PMS catalog re-import over an occupied room leaves the stay and the status untouched`() {
            val current = stay().reservation
            val occupiedAt = applied(current.id)
            assertEquals("OCCUPIED-a", roomStatus())
            val input =
                com.diid.stayflow.property.application.command.SyncPmsRoomsCommand(
                    pmsScope(),
                    listOf(
                        com.diid.stayflow.property.application.command
                            .PmsRoomInput("R", "R", "T", "F", "DIRTY"),
                        com.diid.stayflow.property.application.command
                            .PmsRoomInput("NEW", "NEW", "T", "F", null),
                    ),
                )
            repeat(2) { syncPms.execute(input) }
            assertEquals("OCCUPIED-a", roomStatus())
            assertEquals(current.expiresAt, storedExpiry(current.id))
            assertEquals(false, finalized(current.id))
            assertEquals(occupiedAt, applied(current.id))
            assertEquals(0, cleanupCount())
            assertEquals("DIRTY-a", jdbc.queryForObject("select room_status_id from rooms where name='NEW'", String::class.java))
        }

        @Test fun `manual and automatic checkout failures roll back reservation room task history and inbox`() {
            seedHousekeeper()
            val current = stay(60)
            checkoutTasks.failAfterCreate = true
            assertThrows(ReservationOperationException::class.java) {
                close.execute(CloseReservationCommand(checkoutOwner(), "hotel-a", current.reservation.id))
            }
            assertEquals(current.reservation.expiresAt, storedExpiry(current.reservation.id))
            assertEquals("OCCUPIED-a", roomStatus())
            assertEquals(false, finalized(current.reservation.id))
            assertEquals(0, cleanupCount())
            assertEquals(0, rows("notifications"))
            assertEquals(0, rows("request_activities"))
            clock.now = current.reservation.expiresAt
            assertEquals(0, finalizeDue.execute())
            assertEquals("OCCUPIED-a", roomStatus())
            assertEquals(0, cleanupCount())
            checkoutTasks.failAfterCreate = false
            assertEquals(1, finalizeDue.execute())
            assertEquals(1, cleanupCount())
            assertEquals("DIRTY-a", roomStatus())
        }

        @Test fun `concurrent manual scheduled and PMS checkout produce only one cleanup and inbox item`() {
            seedHousekeeper()
            val current = stay(60)
            observedStay()
            clock.now = current.reservation.expiresAt
            val pool = Executors.newFixedThreadPool(3)
            val start = CountDownLatch(1)
            try {
                val manual =
                    pool.submit {
                        start.await()
                        close.execute(CloseReservationCommand(checkoutOwner(), "hotel-a", current.reservation.id))
                    }
                val scheduled =
                    pool.submit {
                        start.await()
                        finalizeDue.execute()
                    }
                val pms =
                    pool.submit {
                        start.await()
                        pmsDirty()
                    }
                start.countDown()
                manual.get(20, TimeUnit.SECONDS)
                scheduled.get(20, TimeUnit.SECONDS)
                pms.get(20, TimeUnit.SECONDS)
                assertEquals(1, cleanupCount())
                assertEquals(1, rows("notifications"))
                assertEquals("DIRTY-a", roomStatus())
                assertEquals(true, finalized(current.reservation.id))
            } finally {
                pool.shutdownNow()
            }
        }

        @Test fun `cancelling before arrival does not dirty or broadcast and cannot later activate`() {
            val future =
                register.execute(
                    RegisterReservationCommand(
                        checkoutOwner(),
                        "hotel-a",
                        "room-a",
                        clock.now.plusSeconds(7200),
                        clock.now.plusSeconds(3600),
                    ),
                )
            close.execute(CloseReservationCommand(checkoutOwner(), "hotel-a", future.reservation.id))
            assertEquals("status-a", roomStatus())
            assertEquals(0, cleanupCount())
            clock.now = clock.now.plusSeconds(8000)
            assertEquals(0, activate.execute())
            assertEquals(0, finalizeDue.execute())
            assertEquals(0, cleanupCount())
        }

        private fun stay(seconds: Long = 7200) =
            register.execute(
                RegisterReservationCommand(
                    ReservationActor(ReservationActorKind.OWNER, "owner-a", null),
                    "hotel-a",
                    "room-a",
                    clock.now.plusSeconds(seconds),
                ),
            )

        private fun me(
            token: String,
            expected: Int = 200,
        ) = call(get("/api/authentication/me"), token, expected = expected)

        private fun rows(table: String) = jdbc.queryForObject("select count(*) from $table", Int::class.java)!!

        private fun storedExpiry(id: String) =
            jdbc.queryForObject("select expires_at from reservations where id=?", java.sql.Timestamp::class.java, id)!!.toInstant()

        private fun assertPng(bytes: ByteArray) {
            assertTrue(bytes.size > 8)
            assertArrayEquals(byteArrayOf(-119, 80, 78, 71, 13, 10, 26, 10), bytes.take(8).toByteArray())
        }

        private fun roomStatus() = jdbc.queryForObject("select room_status_id from rooms where id='room-a'", String::class.java)

        private fun applied(id: String) =
            jdbc.queryForObject("select occupancy_applied_at from reservations where id=?", java.sql.Timestamp::class.java, id)

        @Test fun `next stay cannot adopt preceding occupancy before its checkout is finalized`() {
            val first = stay(60).reservation
            val next =
                register
                    .execute(
                        RegisterReservationCommand(
                            checkoutOwner(),
                            "hotel-a",
                            "room-a",
                            first.expiresAt.plusSeconds(3600),
                            first.expiresAt,
                        ),
                    ).reservation
            clock.now = first.expiresAt
            pmsOccupied()
            assertNull(applied(next.id))
            assertEquals(0, activate.execute())
            assertEquals(1, finalizeDue.execute())
            assertEquals("DIRTY-a", roomStatus())
            assertEquals(1, cleanupCount())
            assertNull(applied(next.id))
            jdbc.update("update rooms set room_status_id='status-a' where id='room-a'")
            assertEquals(1, activate.execute())
            assertNotNull(applied(next.id))
        }

        private fun pmsOccupied() =
            reconcilePms.execute(
                com.diid.stayflow.property.application.command.ReconcilePmsRoomStatusesCommand(
                    pmsScope(),
                    listOf(
                        com.diid.stayflow.property.application.command
                            .PmsRoomStatusInput("R", "OCCUPIED"),
                    ),
                ),
            )

        @Test fun `PMS occupancy records arrived stay and early checkout broadcasts once`() {
            val start = clock.now.plusSeconds(60)
            val current =
                register
                    .execute(
                        RegisterReservationCommand(checkoutOwner(), "hotel-a", "room-a", start.plusSeconds(3600), start),
                    ).reservation
            clock.now = start
            pmsOccupied()
            assertEquals(start, applied(current.id)!!.toInstant())
            assertEquals("OCCUPIED-a", roomStatus())
            clock.now = start.plusSeconds(10)
            pmsOccupied()
            assertEquals(start, applied(current.id)!!.toInstant())
            close.execute(CloseReservationCommand(checkoutOwner(), "hotel-a", current.id))
            assertEquals("DIRTY-a", roomStatus())
            assertEquals(1, cleanupCount())
            pmsDirty()
            finalizeDue.execute()
            assertEquals(1, cleanupCount())
        }

        @Test fun `PMS before registration is recognized and scheduled checkout cleans once`() {
            pmsOccupied()
            assertEquals(0, rows("reservations"))
            val current = stay(60).reservation
            assertEquals(clock.now, applied(current.id)!!.toInstant())
            clock.now = current.expiresAt
            assertEquals(1, finalizeDue.execute())
            assertEquals("DIRTY-a", roomStatus())
            assertEquals(1, cleanupCount())
            assertEquals(0, finalizeDue.execute())
        }

        @Test fun `PMS before arrival leaves future stay untouched then activation recognizes occupancy`() {
            val start = clock.now.plusSeconds(60)
            val current =
                register
                    .execute(
                        RegisterReservationCommand(checkoutOwner(), "hotel-a", "room-a", start.plusSeconds(3600), start),
                    ).reservation
            pmsOccupied()
            assertNull(applied(current.id))
            assertEquals(0, activate.execute())
            clock.now = start
            assertEquals(1, activate.execute())
            assertEquals(start, applied(current.id)!!.toInstant())
            assertEquals(0, activate.execute())
            clock.now = current.expiresAt
            assertEquals(1, finalizeDue.execute())
            assertEquals(1, cleanupCount())
        }

        @Test fun `unchanged PMS occupancy repairs missing marker without reopening finished stays`() {
            val current = stay().reservation
            jdbc.update("update reservations set occupancy_applied_at=null where id=?", current.id)
            pmsOccupied()
            assertNotNull(applied(current.id))
            close.execute(CloseReservationCommand(checkoutOwner(), "hotel-a", current.id))
            val marked = applied(current.id)
            clock.now = clock.now.plusSeconds(1)
            pmsOccupied()
            assertEquals(marked, applied(current.id))
            assertTrue(finalized(current.id)!!)
            assertEquals(1, cleanupCount())
        }

        @Test fun `PMS occupancy and marker roll back together on persistence failure`() {
            val start = clock.now.plusSeconds(60)
            val current =
                register
                    .execute(
                        RegisterReservationCommand(checkoutOwner(), "hotel-a", "room-a", start.plusSeconds(3600), start),
                    ).reservation
            clock.now = start
            jdbc.execute("alter table reservations add constraint test_reject_occupancy check (occupancy_applied_at is null)")
            try {
                assertThrows(Exception::class.java) { pmsOccupied() }
                assertEquals("status-a", roomStatus())
                assertNull(applied(current.id))
            } finally {
                jdbc.execute("alter table reservations drop constraint test_reject_occupancy")
            }
            pmsOccupied()
            assertNotNull(applied(current.id))
            assertEquals("OCCUPIED-a", roomStatus())
        }

        @Test fun `PMS occupancy is recognized by the status snapshot, never by the catalog import`() {
            val current = stay().reservation
            jdbc.update("update reservations set occupancy_applied_at=null where id=?", current.id)
            syncPms.execute(
                com.diid.stayflow.property.application.command.SyncPmsRoomsCommand(
                    pmsScope(),
                    listOf(
                        com.diid.stayflow.property.application.command
                            .PmsRoomInput("R", "R", "T", "F", "OCCUPIED"),
                    ),
                ),
            )
            assertNull(applied(current.id))
            pmsOccupied()
            val marked = applied(current.id)
            assertNotNull(marked)
            clock.now = clock.now.plusSeconds(1)
            pmsOccupied()
            assertEquals(marked, applied(current.id))
        }

        @Test fun `immediate registration occupies ready room atomically without property update permission`() {
            clock.now = clock.now.plusNanos(500_000_000)
            val created = call(post(base), staff, mapOf("roomId" to "room-a", "expiresAt" to clock.now.plusSeconds(7200).toString()), 201)
            assertEquals("OCCUPIED-a", roomStatus())
            assertNotNull(applied(created["reservation"]["id"].asText()))
            me(created["guestCredential"]["accessToken"].asText())
        }

        @Test fun `future activation waits for arrival and ready status then never overwrites later manual changes`() {
            val start = clock.now.plusSeconds(60)
            val created =
                call(
                    post(base),
                    staff,
                    mapOf(
                        "roomId" to "room-a",
                        "startsAt" to start.toString(),
                        "expiresAt" to start.plusSeconds(3600).toString(),
                    ),
                    201,
                )
            val id = created["reservation"]["id"].asText()
            assertEquals("status-a", roomStatus())
            assertEquals(0, activate.execute())
            clock.now = start
            for (status in listOf("DIRTY-a", "MAINTENANCE-a")) {
                jdbc.update("update rooms set room_status_id=? where id='room-a'", status)
                assertEquals(0, activate.execute())
                assertEquals(status, roomStatus())
                assertNull(applied(id))
            }
            jdbc.update("update rooms set room_status_id='status-a' where id='room-a'")
            assertEquals(1, activate.execute())
            assertEquals("OCCUPIED-a", roomStatus())
            jdbc.update("update rooms set room_status_id='DIRTY-a' where id='room-a'")
            assertEquals(0, activate.execute())
            assertEquals("DIRTY-a", roomStatus())
        }

        @Test fun `failed activation marker rolls room update back and retries successfully`() {
            val start = clock.now.plusSeconds(60)
            val created =
                call(
                    post(base),
                    staff,
                    mapOf(
                        "roomId" to "room-a",
                        "startsAt" to start.toString(),
                        "expiresAt" to start.plusSeconds(3600).toString(),
                    ),
                    201,
                )
            val id = created["reservation"]["id"].asText()
            clock.now = start
            jdbc.execute("alter table reservations add constraint test_reject_occupancy check (occupancy_applied_at is null)")
            try {
                assertEquals(0, activate.execute())
                assertEquals("status-a", roomStatus())
                assertNull(applied(id))
            } finally {
                jdbc.execute("alter table reservations drop constraint test_reject_occupancy")
            }
            assertEquals(1, activate.execute())
            assertEquals("OCCUPIED-a", roomStatus())
            assertNotNull(applied(id))
        }

        @Test fun `cancelled or expired future stays never occupy`() {
            val actor = ReservationActor(ReservationActorKind.OWNER, "owner-a", null)
            val start = clock.now.plusSeconds(60)
            val cancelled = register.execute(RegisterReservationCommand(actor, "hotel-a", "room-a", start.plusSeconds(60), start))
            close.execute(CloseReservationCommand(actor, "hotel-a", cancelled.reservation.id))
            register.execute(RegisterReservationCommand(actor, "hotel-a", "room-a", start.plusSeconds(60), start))
            clock.now = start.plusSeconds(60)
            assertEquals(0, activate.execute())
            assertEquals("status-a", roomStatus())
        }

        @Test fun `nonoverlapping stays allow adjacent windows and summaries prefer current then earliest future`() {
            val actor = ReservationActor(ReservationActorKind.OWNER, "owner-a", null)
            val current = stay(60).reservation
            val near =
                register
                    .execute(
                        RegisterReservationCommand(actor, "hotel-a", "room-a", clock.now.plusSeconds(120), clock.now.plusSeconds(60)),
                    ).reservation
            register.execute(RegisterReservationCommand(actor, "hotel-a", "room-a", clock.now.plusSeconds(240), clock.now.plusSeconds(180)))
            assertEquals(current.id, call(get("$base/room-stays").param("roomIds", "room-a"), staff)[0]["id"].asText())
            call(patch("$base/${current.id}/expiry"), staff, mapOf("expiresAt" to clock.now.plusSeconds(61).toString()), 409)
            call(
                post(base),
                staff,
                mapOf(
                    "roomId" to "room-a",
                    "startsAt" to clock.now.plusSeconds(119).toString(),
                    "expiresAt" to clock.now.plusSeconds(181).toString(),
                ),
                409,
            )
            close.execute(CloseReservationCommand(actor, "hotel-a", current.id))
            assertEquals(near.id, call(get("$base/room-stays").param("roomIds", "room-a"), staff)[0]["id"].asText())
        }

        @Test fun `room stay summaries preserve dates include ended stays and enforce scope`() {
            val stay = stay()
            val id = stay.reservation.id
            val summary = call(get("$base/room-stays").param("roomIds", "room-a"), staff)
            assertEquals(1, summary.size())
            assertEquals(id, summary[0]["id"].asText())
            assertEquals(clock.now.toString(), summary[0]["startsAt"].asText())
            assertFalse(summary[0].has("guestCredential"))
            call(get("$base/room-stays").param("roomIds", "room-b"), staff, expected = 404)
            call(get("$base/room-stays").param("roomIds", "room-a", "room-b"), staff, expected = 404)
            call(get("$base/room-stays").param("roomIds", "room-a"), stay.guestCredential.accessToken, expected = 403)
            // Authorization comes before the room list is judged.
            call(get("$base/room-stays"), stay.guestCredential.accessToken, expected = 403)
            assertEquals("RESERVATION_INVALID_INPUT", call(get("$base/room-stays"), staff, expected = 400)["code"].asText())
            call(get("$base/room-stays").param("roomIds", *Array(101) { "room-a" }), staff, expected = 400)
            call(post("$base/$id/close"), staff)
            assertEquals(id, call(get("$base/room-stays").param("roomIds", "room-a"), staff)[0]["id"].asText())
            val next = stay()
            assertEquals(next.reservation.id, call(get("$base/room-stays").param("roomIds", "room-a"), staff)[0]["id"].asText())
        }

        @Test fun `simultaneous registrations serialize on room and create only one stay`() {
            val executor = Executors.newFixedThreadPool(2)
            try {
                val ready = java.util.concurrent.CountDownLatch(2)
                val go = java.util.concurrent.CountDownLatch(1)
                val attempts =
                    (1..2).map {
                        executor.submit<Boolean> {
                            ready.countDown()
                            go.await(10, TimeUnit.SECONDS)
                            try {
                                stay()
                                true
                            } catch (failure: ReservationOperationException) {
                                assertEquals(ReservationOperationFailureKind.CONFLICT, failure.kind)
                                false
                            }
                        }
                    }
                assertTrue(ready.await(10, TimeUnit.SECONDS))
                go.countDown()
                assertEquals(1, attempts.count { it.get(20, TimeUnit.SECONDS) })
                assertEquals(1, rows("reservations"))
            } finally {
                executor.shutdownNow()
            }
        }

        @Test fun `editable checkin round trips and guest access follows the persisted window`() {
            val start = clock.now.plusSeconds(3600)
            val end = start.plusSeconds(3600)
            val created =
                call(post(base), staff, mapOf("roomId" to "room-a", "startsAt" to start.toString(), "expiresAt" to end.toString()), 201)
            val id = created["reservation"]["id"].asText()
            val token = created["guestCredential"]["accessToken"].asText()
            assertEquals(start.toString(), created["reservation"]["startsAt"].asText())
            assertEquals(start.toString(), call(get("$base/$id"), staff)["startsAt"].asText())
            assertEquals(
                start,
                jdbc.queryForObject("select starts_at from reservations where id=?", java.sql.Timestamp::class.java, id)!!.toInstant(),
            )
            assertEquals(
                start,
                SignedJWT
                    .parse(token)
                    .jwtClaimsSet.notBeforeTime
                    .toInstant(),
            )
            me(token, 401)
            clock.now = start.minusSeconds(1)
            me(token, 401)
            clock.now = start
            me(token)
            // Current reservation data is rechecked independently of the already-issued JWT.
            jdbc.update("update reservations set starts_at=? where id=?", java.sql.Timestamp.from(start.plusSeconds(60)), id)
            me(token, 401)
            clock.now = start.plusSeconds(60)
            me(token)
            clock.now = end
            me(token, 401)
        }

        @Test fun `registration validates checkout after editable checkin and defaults old clients to now`() {
            val expiry = clock.now.plusSeconds(3600)
            call(post(base), staff, mapOf("roomId" to "room-a", "startsAt" to expiry.toString(), "expiresAt" to expiry.toString()), 400)
            assertEquals(0, rows("reservations"))
            val created = call(post(base), staff, mapOf("roomId" to "room-a", "expiresAt" to expiry.toString()), 201)
            assertEquals(clock.now.toString(), created["reservation"]["startsAt"].asText())
            me(created["guestCredential"]["accessToken"].asText())
        }

        @Test fun `HTTP create returns credentials and close revokes them idempotently`() {
            val created = response(post(base), staff, mapOf("roomId" to "room-a", "expiresAt" to clock.now.plusSeconds(7200).toString()))
            assertEquals(201, created.status, created.contentAsString)
            assertEquals("no-store", created.getHeader("Cache-Control"))
            val body = json.readTree(created.contentAsString)
            val id = body["reservation"]["id"].asText()
            assertEquals("$base/$id", created.getHeader("Location"))
            assertEquals("room-a", body["reservation"]["roomId"].asText())
            assertFalse(body["guestCredential"].has("qrPngBase64"))
            val guest = body["guestCredential"]["accessToken"].asText()
            me(guest)
            val closed = call(post("$base/$id/close"), staff)
            assertEquals(clock.now, Instant.parse(closed["expiresAt"].asText()))
            assertEquals(closed, call(post("$base/$id/close"), owner))
            me(guest, 401)
            assertEquals(1, rows("reservations"))
            val operations =
                jdbc.queryForList(
                    "select details->>'operation' as operation from staff_activities where " +
                        "target_type='RESERVATION' and action='reservation.reservation.update'",
                )
            assertEquals(setOf("create", "close"), operations.map { it["operation"] }.toSet())
        }

        @Test fun `HTTP create and close enforce identity permissions and accommodation boundaries before writing`() {
            val stay = stay()
            val id = stay.reservation.id
            val body = mapOf("roomId" to "room-a", "expiresAt" to clock.now.plusSeconds(7200).toString())
            for ((token, status) in listOf(null to 401, stay.guestCredential.accessToken to 403)) {
                call(post(base), token, body, status)
                call(post("$base/$id/close"), token, expected = status)
            }
            for (permission in listOf("reservation.reservation.update", "reservation.qr.generate")) {
                jdbc.update("delete from authorization_staff_permissions where staff_id='staff' and permission_code=?", permission)
                call(post(base), staff, body, 403)
                if (permission == "reservation.reservation.update") call(post("$base/$id/close"), staff, expected = 403)
                grant(permission)
            }
            for (token in listOf(owner, staff)) {
                val foreign = "/api/booking/accommodations/hotel-b/reservations"
                call(post(foreign), token, body + ("roomId" to "room-b"), 404)
                call(post("$foreign/$id/close"), token, expected = 404)
                call(post(base), token, body + ("roomId" to "room-b"), 404)
            }
            call(post("$base/missing/close"), staff, expected = 404)
            assertEquals(1, rows("reservations"))
            assertEquals(stay.reservation.expiresAt, storedExpiry(id))
        }

        @Test fun `HTTP registration validates body and rolls back credential or activity failures`() {
            val body = mapOf("roomId" to "room-a", "expiresAt" to clock.now.plusSeconds(7200).toString())
            for (invalid in listOf(
                emptyMap(),
                body - "roomId",
                body + ("expiresAt" to "invalid"),
            )) {
                assertEquals("RESERVATION_INVALID_INPUT", call(post(base), staff, invalid, 400)["code"].asText())
            }
            val past = call(post(base), staff, body + ("expiresAt" to clock.now.toString()), 400)
            assertEquals("RESERVATION_EXPIRY_NOT_FUTURE", past["code"].asText())
            qr.fail = true
            call(post(base), staff, body, 503)
            checkoutTasks.failAfterCreate = false
            qr.fail = false
            activity.fail = true
            call(post(base), staff, body, 503)
            assertEquals(0, rows("reservations"))
            assertEquals("status-a", roomStatus())
            activity.fail = false
            val created = call(post(base), owner, body, 201)
            val id = created["reservation"]["id"].asText()
            val expiry = storedExpiry(id)
            activity.fail = true
            call(post("$base/$id/close"), staff, expected = 503)
            assertEquals(expiry, storedExpiry(id))
        }

        @Test fun `staff reservation mutations append scoped activity and failed append rolls expiry back`() {
            val stay = stay()
            val id = stay.reservation.id
            val changed = clock.now.plusSeconds(3600)
            call(patch("$base/$id/expiry"), staff, mapOf("expiresAt" to changed.toString()))
            call(post("$base/$id/qr"), staff)
            val rows = jdbc.queryForList("select * from staff_activities where target_type='RESERVATION' order by action")
            assertEquals(2, rows.size)
            assertTrue(
                rows.all {
                    it["target_id"] == id && it["staff_id"] == "staff" && it["accommodation_id"] == "hotel-a" &&
                        it["shift_id"] != null
                },
            )
            assertEquals(setOf("reservation.reservation.update", "reservation.qr.generate"), rows.map { it["action"] }.toSet())
            activity.fail = true
            call(patch("$base/$id/expiry"), staff, mapOf("expiresAt" to clock.now.plusSeconds(1800).toString()), expected = 503)
            assertEquals(changed, storedExpiry(id))
            assertEquals(2, jdbc.queryForObject("select count(*) from staff_activities where target_type='RESERVATION'", Int::class.java))
        }

        @Test fun `registered production JWT and repeat QR authenticate directly beyond fifteen minutes without refresh rows`() {
            val refreshRows = rows("auth_refresh_sessions")
            val result = stay()
            val credential = result.guestCredential
            val claims = SignedJWT.parse(credential.accessToken).jwtClaimsSet
            assertEquals(result.reservation.id, claims.subject)
            assertEquals("GUEST", claims.getStringClaim("subject_type"))
            assertNull(claims.getClaim("accommodation_id"))
            assertEquals(listOf("stayflow-api"), claims.audience)
            assertEquals(result.reservation.expiresAt, claims.expirationTime.toInstant())
            assertFalse(claims.claims.containsKey("session_id"))
            assertTrue(credential.guestUrl.startsWith("https://guest.example.test/stay#"))
            assertTrue(credential.guestUrl.endsWith("#access_token=${credential.accessToken}"))
            assertEquals(result.reservation.id, me(credential.accessToken)["id"].asText())
            val qrResponse = response(post("$base/${result.reservation.id}/qr"), staff)
            assertEquals(200, qrResponse.status, qrResponse.contentAsString)
            assertTrue(qrResponse.getHeader("Cache-Control")!!.contains("no-store"))
            val repeated = json.readTree(qrResponse.contentAsString)
            assertFalse(repeated.has("qrPngBase64"))
            me(repeated["accessToken"].asText())
            me(credential.accessToken)
            clock.now = clock.now.plusSeconds(3600)
            me(credential.accessToken)
            me(repeated["accessToken"].asText())
            assertEquals(refreshRows, rows("auth_refresh_sessions"))
        }

        @Test fun `Owner and explicit Staff capabilities enforce scope and reject Guest management`() {
            val result = stay()
            val id = result.reservation.id
            assertEquals("room-a", call(get("$base/$id"), staff)["roomId"].asText())
            call(get("$base/$id"))
            call(get("$base/missing"), staff, expected = 404)
            call(get("$base/$id"), null, expected = 401)
            val foreign =
                register.execute(
                    RegisterReservationCommand(
                        ReservationActor(ReservationActorKind.OWNER, "owner-b", null),
                        "hotel-b",
                        "room-b",
                        clock.now.plusSeconds(7200),
                    ),
                )
            for (actor in listOf(owner, staff)) {
                call(get("$base/${foreign.reservation.id}"), actor, expected = 404)
                call(get("/api/booking/accommodations/hotel-b/reservations/${foreign.reservation.id}"), actor, expected = 404)
            }
            val guest = result.guestCredential.accessToken
            call(get("$base/$id"), guest, expected = 403)
            call(patch("$base/$id/expiry"), guest, mapOf("expiresAt" to clock.now.plusSeconds(8000).toString()), 403)
            call(post("$base/$id/qr"), guest, expected = 403)
            for (permission in permissions) {
                jdbc.update("delete from authorization_staff_permissions where staff_id='staff' and permission_code=?", permission)
                when (permission) {
                    "reservation.reservation.read" -> {
                        call(get("$base/$id"), staff, expected = 403)
                    }

                    "reservation.reservation.update" -> {
                        call(
                            patch("$base/$id/expiry"),
                            staff,
                            mapOf("expiresAt" to clock.now.plusSeconds(8000).toString()),
                            403,
                        )
                    }

                    else -> {
                        call(post("$base/$id/qr"), staff, expected = 403)
                    }
                }
                grant(permission)
            }
        }

        @Test fun `shortening active expiry revokes a longer lived bearer using current reservation`() {
            val result = stay()
            val shorter = clock.now.plusSeconds(1800)
            val updated =
                call(
                    patch("$base/${result.reservation.id}/expiry"),
                    staff,
                    mapOf("expiresAt" to shorter.plusNanos(999_999_999).toString()),
                )
            assertEquals(shorter, Instant.parse(updated["expiresAt"].asText()))
            assertEquals(shorter, storedExpiry(result.reservation.id))
            val recordedExpiry =
                jdbc.queryForObject(
                    "select details->>'expiresAt' from staff_activities where target_type='RESERVATION' " +
                        "and target_id=? and action='reservation.reservation.update'",
                    String::class.java,
                    result.reservation.id,
                )
            assertEquals(shorter, Instant.parse(recordedExpiry))
            assertEquals(updated["expiresAt"].asText(), recordedExpiry)
            assertEquals("room-a", updated["roomId"].asText())
            me(result.guestCredential.accessToken)
            clock.now = shorter
            assertTrue(
                SignedJWT
                    .parse(result.guestCredential.accessToken)
                    .jwtClaimsSet.expirationTime
                    .toInstant()
                    .isAfter(clock.now),
            )
            me(result.guestCredential.accessToken, 401)
        }

        @Test fun `extending an active stay requires newly generated token to outlive original signed expiry`() {
            val result = stay(1800)
            val extended = clock.now.plusSeconds(7200)
            call(patch("$base/${result.reservation.id}/expiry"), staff, mapOf("expiresAt" to extended.toString()))
            val renewed = call(post("$base/${result.reservation.id}/qr"), staff)
            assertEquals(extended, Instant.parse(renewed["expiresAt"].asText()))
            clock.now = result.reservation.expiresAt
            me(result.guestCredential.accessToken, 401)
            me(renewed["accessToken"].asText())
        }

        @Test fun `close expires access idempotently and retains request and communication history`() {
            val result = stay()
            val id = result.reservation.id
            // A finished request is history: closing the stay keeps it as it is (open ones are withdrawn, see Task).
            jdbc.update(
                "insert into requests(id,accommodation_id,room_id,reservation_id,category,content," +
                    "status,origin,created_at,updated_at) values ('request','hotel-a','room-a',?," +
                    "'test-only','retained','completed','test-only',now(),now())",
                id,
            )
            jdbc.update(
                "insert into communication_channels(id,accommodation_id,request_id,name,created_at," +
                    "updated_at) values ('channel','hotel-a','request','Stay',now(),now())",
            )
            jdbc.update(
                "insert into communication_messages(id,accommodation_id,channel_id," +
                    "sender_reservation_id,body,client_message_id,created_at,updated_at) values " +
                    "('message','hotel-a','channel',?,'retained','client-message',now(),now())",
                id,
            )
            val closed =
                close.execute(
                    CloseReservationCommand(ReservationActor(ReservationActorKind.OWNER, "owner-a", null), "hotel-a", id),
                )
            assertEquals(clock.now, closed.expiresAt)
            assertEquals(
                closed,
                close.execute(CloseReservationCommand(ReservationActor(ReservationActorKind.OWNER, "owner-a", null), "hotel-a", id)),
            )
            me(result.guestCredential.accessToken, 401)
            assertEquals(1, rows("reservations"))
            assertEquals(2, rows("requests")) // Existing request plus one checkout cleanup.
            assertEquals("completed", jdbc.queryForObject("select status from requests where id='request'", String::class.java))
            assertEquals(1, rows("communication_messages"))
            call(get("$base/$id"), staff)
            call(post("$base/$id/qr"), staff, expected = 409)
            call(patch("$base/$id/expiry"), staff, mapOf("expiresAt" to clock.now.plusSeconds(7200).toString()), 409)
            assertEquals(clock.now, storedExpiry(id))
        }

        @Test fun `registration validates scope availability and expiry while close can finish a suspended stay`() {
            val missing =
                assertThrows(ReservationOperationException::class.java) {
                    register.execute(
                        RegisterReservationCommand(
                            ReservationActor(ReservationActorKind.OWNER, "owner-a", null),
                            "hotel-a",
                            "room-b",
                            clock.now.plusSeconds(7200),
                        ),
                    )
                }
            assertEquals(ReservationOperationFailureKind.NOT_FOUND, missing.kind)
            val invalid = assertThrows(ReservationOperationException::class.java) { stay(0) }
            assertEquals(ReservationOperationFailureKind.INVALID_INPUT, invalid.kind)
            jdbc.update("update rooms set is_active=false where id='room-a'")
            assertEquals(ReservationOperationFailureKind.CONFLICT, assertThrows(ReservationOperationException::class.java) { stay() }.kind)
            jdbc.update("update rooms set is_active=true where id='room-a'")
            val result = stay()
            jdbc.update("update accommodations set status='suspended' where id='hotel-a'")
            assertEquals(ReservationOperationFailureKind.CONFLICT, assertThrows(ReservationOperationException::class.java) { stay() }.kind)
            assertEquals(
                clock.now,
                close
                    .execute(
                        CloseReservationCommand(
                            ReservationActor(ReservationActorKind.OWNER, "owner-a", null),
                            "hotel-a",
                            result.reservation.id,
                        ),
                    ).expiresAt,
            )
            assertEquals(1, rows("reservations"))
        }

        @Test fun `QR transport failure rolls back registration and can be retried without orphan reservation`() {
            qr.fail = true
            val failure = assertThrows(ReservationOperationException::class.java) { stay() }
            assertEquals(ReservationOperationFailureKind.UNAVAILABLE, failure.kind)
            assertEquals(0, rows("reservations"))
            checkoutTasks.failAfterCreate = false
            qr.fail = false
            val result = stay()
            assertEquals(1, rows("reservations"))
            me(result.guestCredential.accessToken)
        }

        @Test fun `HTTP exposes stable invalid input errors and does not delete reservations`() {
            val result = stay()
            val id = result.reservation.id
            val invalid = call(patch("$base/$id/expiry"), staff, mapOf("expiresAt" to "not-an-instant"), 400)
            assertEquals("RESERVATION_INVALID_INPUT", invalid["code"].asText())
            call(patch("$base/$id/expiry"), staff, emptyMap<String, String>(), 400)
            val past = call(patch("$base/$id/expiry"), staff, mapOf("expiresAt" to clock.now.toString()), 400)
            assertEquals("RESERVATION_EXPIRY_NOT_FUTURE", past["code"].asText())
            for (request in listOf(delete("$base/$id"))) {
                val resultResponse = response(request, staff)
                assertTrue(resultResponse.status in setOf(404, 405), resultResponse.contentAsString)
            }
            assertEquals(1, rows("reservations"))
        }

        @Test fun `concurrent room deactivation and registration serialize on accommodation and preserve available room invariant`() {
            val roomPath = "/api/property/accommodations/hotel-a/rooms/room-a"
            val start = CountDownLatch(1)
            val ready = CountDownLatch(2)
            val pool = Executors.newFixedThreadPool(2)
            try {
                val registration =
                    pool.submit<Boolean> {
                        ready.countDown()
                        check(start.await(10, TimeUnit.SECONDS))
                        try {
                            stay()
                            true
                        } catch (failure: ReservationOperationException) {
                            assertEquals(ReservationOperationFailureKind.CONFLICT, failure.kind, failure.message)
                            false
                        }
                    }
                val deactivation =
                    pool.submit<MockHttpServletResponse> {
                        ready.countDown()
                        check(start.await(10, TimeUnit.SECONDS))
                        response(delete(roomPath), owner)
                    }
                assertTrue(ready.await(10, TimeUnit.SECONDS))
                start.countDown()
                val registered = registration.get(20, TimeUnit.SECONDS)
                val deleted = deactivation.get(20, TimeUnit.SECONDS)
                if (registered) {
                    assertEquals(409, deleted.status, deleted.contentAsString)
                } else {
                    assertEquals(200, deleted.status, deleted.contentAsString)
                }
                assertEquals(registered, jdbc.queryForObject("select is_active from rooms where id='room-a'", Boolean::class.java))
                assertEquals(if (registered) 1 else 0, rows("reservations"))
            } finally {
                start.countDown()
                pool.shutdownNow()
            }
        }

        @Test fun `concurrent expiry extension and close cannot reopen a closed reservation`() {
            val result = stay()
            val id = result.reservation.id
            val start = CountDownLatch(1)
            val ready = CountDownLatch(2)
            val pool = Executors.newFixedThreadPool(2)
            try {
                val extension =
                    pool.submit<MockHttpServletResponse> {
                        ready.countDown()
                        check(start.await(10, TimeUnit.SECONDS))
                        response(patch("$base/$id/expiry"), staff, mapOf("expiresAt" to clock.now.plusSeconds(10000).toString()))
                    }
                val closing =
                    pool.submit<ReservationResult> {
                        ready.countDown()
                        check(start.await(10, TimeUnit.SECONDS))
                        close.execute(CloseReservationCommand(ReservationActor(ReservationActorKind.OWNER, "owner-a", null), "hotel-a", id))
                    }
                assertTrue(ready.await(10, TimeUnit.SECONDS))
                start.countDown()
                val extended = extension.get(20, TimeUnit.SECONDS)
                assertTrue(extended.status in setOf(200, 409), extended.contentAsString)
                assertEquals(clock.now, closing.get(20, TimeUnit.SECONDS).expiresAt)
                assertEquals(clock.now, storedExpiry(id))
                me(result.guestCredential.accessToken, 401)
            } finally {
                start.countDown()
                pool.shutdownNow()
            }
        }
    }
