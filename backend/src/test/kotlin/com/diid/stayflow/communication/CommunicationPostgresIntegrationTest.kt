package com.diid.stayflow.communication

import com.diid.stayflow.authentication.LoginIdentityFixture
import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.communication.application.command.ArchiveTaskChannelCommand
import com.diid.stayflow.communication.application.command.ChannelCommand
import com.diid.stayflow.communication.application.command.CommunicationActorInput
import com.diid.stayflow.communication.application.command.CreateChannelCommand
import com.diid.stayflow.communication.application.command.EditMessageCommand
import com.diid.stayflow.communication.application.command.EnsureTaskChannelCommand
import com.diid.stayflow.communication.application.command.LeaveVoiceSessionCommand
import com.diid.stayflow.communication.application.command.MessageUpload
import com.diid.stayflow.communication.application.command.SendMessageCommand
import com.diid.stayflow.communication.application.command.UpdateChannelCommand
import com.diid.stayflow.communication.application.port.inbound.ArchiveChannelUseCase
import com.diid.stayflow.communication.application.port.inbound.ArchiveTaskChannelUseCase
import com.diid.stayflow.communication.application.port.inbound.CreateChannelUseCase
import com.diid.stayflow.communication.application.port.inbound.EditMessageUseCase
import com.diid.stayflow.communication.application.port.inbound.EnsureTaskChannelUseCase
import com.diid.stayflow.communication.application.port.inbound.ListChannelsUseCase
import com.diid.stayflow.communication.application.port.inbound.ListMessagesUseCase
import com.diid.stayflow.communication.application.port.inbound.PulseCommunicationStreamsUseCase
import com.diid.stayflow.communication.application.port.inbound.ReadChannelUseCase
import com.diid.stayflow.communication.application.port.inbound.ReadMessageMediaUseCase
import com.diid.stayflow.communication.application.port.inbound.SendMessageUseCase
import com.diid.stayflow.communication.application.port.inbound.UpdateChannelUseCase
import com.diid.stayflow.communication.application.port.outbound.CommunicationStaffActivity
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.application.port.outbound.MessageMediaStorage
import com.diid.stayflow.communication.application.query.ListChannelsQuery
import com.diid.stayflow.communication.application.query.ListMessagesQuery
import com.diid.stayflow.communication.application.query.ReadMessageMediaQuery
import com.diid.stayflow.communication.application.result.ChannelResult
import com.diid.stayflow.communication.application.result.CommunicationOperationException
import com.diid.stayflow.communication.application.result.CommunicationOperationFailureKind
import com.diid.stayflow.communication.application.result.MessageResult
import com.diid.stayflow.communication.domain.exception.CommunicationFailure
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.model.Channel
import com.diid.stayflow.communication.domain.model.CommunicationActor
import com.diid.stayflow.communication.domain.model.Message
import com.diid.stayflow.communication.domain.model.VoiceEndReason
import com.diid.stayflow.communication.domain.port.outbound.ChannelRepository
import com.diid.stayflow.communication.domain.port.outbound.MessageRepository
import com.diid.stayflow.shared.testing.CapturedVerificationEmail
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import jakarta.persistence.EntityManagerFactory
import org.hibernate.SessionFactory
import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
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
import org.springframework.dao.DataIntegrityViolationException
import org.springframework.http.MediaType
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.annotation.DirtiesContext
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import java.awt.image.BufferedImage
import java.io.ByteArrayOutputStream
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.Base64
import java.util.concurrent.CountDownLatch
import java.util.concurrent.ExecutionException
import java.util.concurrent.Executors
import java.util.concurrent.Future
import java.util.concurrent.TimeUnit
import javax.imageio.ImageIO

@SpringBootTest @AutoConfigureMockMvc
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
@Import(CommunicationPostgresIntegrationTest.TestAdapters::class, CapturedVerificationEmail.Adapters::class)
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@org.junit.jupiter.api.Tag("integration")
class CommunicationPostgresIntegrationTest
    @Autowired
    constructor(
        private val jdbc: JdbcTemplate,
        private val passwords: PasswordHasher,
        private val create: CreateChannelUseCase,
        private val send: SendMessageUseCase,
        private val edit: EditMessageUseCase,
        private val list: ListChannelsUseCase,
        private val messages: ListMessagesUseCase,
        private val read: ReadChannelUseCase,
        private val ensure: EnsureTaskChannelUseCase,
        private val archive: ArchiveTaskChannelUseCase,
        private val media: ReadMessageMediaUseCase,
        private val storage: MessageMediaStorage,
        private val transactions: PlatformTransactionManager,
        private val clock: TestClock,
        private val mvc: MockMvc,
        private val json: ObjectMapper,
        private val mail: CapturedVerificationEmail,
        private val channelsForTest: TestChannels,
        private val repository: MessageRepository,
        private val work: CommunicationUnitOfWork,
        private val entityManagerFactory: EntityManagerFactory,
        private val updateChannel: UpdateChannelUseCase,
        private val archiveChannel: ArchiveChannelUseCase,
        private val activity: TestActivity,
        private val guestQr: com.diid.stayflow.booking.application.port.inbound.GenerateReservationQrUseCase,
        private val streamPulse: PulseCommunicationStreamsUseCase,
        private val voiceJoin: com.diid.stayflow.communication.application.port.inbound.JoinVoiceChannelUseCase,
        private val voiceOpen: com.diid.stayflow.communication.application.port.inbound.OpenVoiceChannelUseCase,
        private val voiceParticipants: com.diid.stayflow.communication.application.port.inbound.ReadVoiceParticipantsUseCase,
        private val voiceHeartbeat: com.diid.stayflow.communication.application.port.inbound.HeartbeatVoiceSessionUseCase,
        private val voiceLeave: com.diid.stayflow.communication.application.port.inbound.LeaveVoiceSessionUseCase,
        private val voiceSignal: com.diid.stayflow.communication.application.port.inbound.SignalVoiceTransmissionUseCase,
        private val voiceClose: com.diid.stayflow.communication.application.port.inbound.CloseVoiceChannelUseCase,
        private val voiceSessions: com.diid.stayflow.communication.domain.port.outbound.VoiceSessionRepository,
    ) {
        companion object {
            @JvmStatic @DynamicPropertySource
            fun properties(registry: DynamicPropertyRegistry) {
                registry.add("task.deadlines.enabled") { "false" }
                registry.add("communication.runtime.scheduling-enabled") { "false" }
                registry.add("communication.voice.livekit.url") { "ws://localhost:7880" }
                registry.add("communication.voice.livekit.api-key") { "test-key" }
                registry.add("communication.voice.livekit.api-secret") { "a".repeat(32) }
                registry.add("staff.work-shift.expiry-enabled") { "false" }
                registry.add("spring.datasource.url") { System.getenv("AUTH_TEST_DATABASE_URL") }
                registry.add("spring.datasource.username") { System.getenv("AUTH_TEST_DATABASE_USERNAME") }
                registry.add("spring.datasource.password") { System.getenv("AUTH_TEST_DATABASE_PASSWORD") }
                registry.add("authentication.access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 1 }) }
                registry.add("authentication.guest-access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 2 }) }
                registry.add("reservation.guest-access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 2 }) }
                registry.add("authentication.secret-pepper") { Base64.getEncoder().encodeToString(ByteArray(32) { 3 }) }
                registry.add("reservation.guest-app-url") { "https://guest.example.test/stay" }
                registry.add("communication.media.root") { System.getProperty("java.io.tmpdir") + "/communication-postgres-test-media" }
            }
        }

        class TestClock : Clock() {
            @Volatile var now: Instant = Instant.parse("2026-09-06T12:00:00Z")

            override fun instant() = now

            override fun getZone(): ZoneId = ZoneOffset.UTC

            override fun withZone(zone: ZoneId): Clock = this
        }

        class TestActivity(
            private val delegate: CommunicationStaffActivity,
        ) : CommunicationStaffActivity {
            @Volatile var fail = false

            override fun append(
                actor: CommunicationActor,
                accommodationId: String,
                action: String,
                channelId: String,
                occurredAt: Instant,
            ) {
                if (fail) {
                    throw CommunicationFailure(
                        "COMMUNICATION_ACTIVITY_UNAVAILABLE",
                        CommunicationFailureKind.UNAVAILABLE,
                        "Simulated activity failure",
                    )
                }
                delegate.append(actor, accommodationId, action, channelId, occurredAt)
            }
        }

        class TestChannels(
            private val delegate: ChannelRepository,
        ) : ChannelRepository by delegate {
            @Volatile var beforeLock: CountDownLatch? = null

            @Volatile var afterNextLock: Pair<CountDownLatch, CountDownLatch>? = null

            override fun findScoped(
                accommodationId: String,
                id: String,
                lock: Boolean,
            ): Channel? {
                if (lock) beforeLock?.countDown()
                val channel = delegate.findScoped(accommodationId, id, lock)
                if (lock) {
                    val pause = synchronized(this) { afterNextLock.also { afterNextLock = null } }
                    if (pause != null) {
                        pause.first.countDown()
                        check(pause.second.await(10, TimeUnit.SECONDS)) { "Test lock pause timed out" }
                    }
                }
                return channel
            }
        }

        @TestConfiguration(proxyBeanMethods = false)
        class TestAdapters {
            @Bean @Primary
            fun communicationTestChannels(
                @Qualifier("communicationChannels") delegate: ChannelRepository,
            ) = TestChannels(delegate)

            @Bean @Primary
            fun communicationTestClock() = TestClock()

            @Bean @Primary
            fun communicationTestActivity(
                @Qualifier("communicationStaffActivity") delegate: CommunicationStaffActivity,
            ) = TestActivity(delegate)
        }

        private val owner = CommunicationActorInput("OWNER", "comm-owner", null)
        private val staff = CommunicationActorInput("STAFF", "comm-staff", "comm-hotel")
        private val guest = CommunicationActorInput("GUEST", "comm-stay", "comm-hotel")
        private lateinit var channel: String
        private val base = "/api/communication/accommodations/comm-hotel/channels"

        @BeforeEach fun seed() {
            activity.fail = false
            channelsForTest.beforeLock = null
            channelsForTest.afterNextLock = null
            clock.now = Instant.parse("2026-09-06T12:00:00Z")
            jdbc.execute("TRUNCATE accommodation_owner, auth_login_identities, auth_refresh_sessions, auth_challenges CASCADE")
            val hash = passwords.passwordHash("correct-password-123")
            jdbc.update(
                "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at," +
                    "updated_at) values ('comm-owner',?,?,'Owner',true,now()," +
                    "now())",
                "comm-owner@example.test",
                LoginIdentityFixture.forEmail(jdbc, "comm-owner@example.test", hash),
            )
            jdbc.update(
                "insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) " +
                    "values ('comm-hotel','comm-owner','Hotel','COMM','test','active','EXTERNAL',now(),now())",
            )
            jdbc.update(
                "insert into floors(id,accommodation_id,code,name,created_at,updated_at) values " +
                    "('comm-floor','comm-hotel','F','Floor',now(),now())",
            )
            jdbc.update(
                "insert into room_statuses(id,accommodation_id,code,name,created_at,updated_at) " +
                    "values ('comm-status','comm-hotel','READY','Status',now(),now())",
            )
            jdbc.update(
                "insert into room_types(id,accommodation_id,code,name,standard_adult," +
                    "standard_children,max_adult,max_children,created_at,updated_at) values ('comm-type'," +
                    "'comm-hotel','T','Type',1,0,2,0,now(),now())",
            )
            jdbc.update(
                "insert into rooms(id,accommodation_id,code,room_type_id,floor_id,room_status_id," +
                    "created_at,updated_at) values ('comm-room','comm-hotel','R','comm-type','comm-floor'," +
                    "'comm-status',now(),now())",
            )
            jdbc.update(
                "insert into reservations(stay_kind,id,room_id,expires_at,accommodation_id,code) select 'GUEST_QR'," +
                    "'comm-stay', id, ?, accommodation_id, 'TEST0001' from rooms where id = 'comm-room'",
                java.sql.Timestamp.from(clock.now.plusSeconds(7200)),
            )
            for (id in listOf("comm-staff", "comm-outsider")) {
                jdbc.update(
                    "insert into accommodation_staffs(id,accommodation_id,email,name,is_active,role_codes," +
                        "permission_codes,created_at,updated_at) values (?,'comm-hotel',?,'Staff',true," +
                        "ARRAY[]::text[],ARRAY[]::text[],now(),now())",
                    id,
                    "$id@example.test",
                )
                jdbc.update(
                    "insert into auth_staff_credentials(staff_id,accommodation_id,login_identity_id," +
                        "created_at,updated_at) values (?,'comm-hotel',?,now(),now())",
                    id,
                    LoginIdentityFixture.forStaff(jdbc, id, hash),
                )
                jdbc.update(
                    "insert into authorization_staff_access(staff_id,accommodation_id,revision,created_at," +
                        "updated_at) values (?,'comm-hotel',1,now(),now())",
                    id,
                )
                jdbc.update(
                    "insert into authorization_staff_roles(staff_id,accommodation_id,role_code) values (?,'comm-hotel','manager')",
                    id,
                )
                for (permission in listOf(
                    "communication.channel.read",
                    "communication.channel.manage",
                    "communication.message.send",
                    "communication.message.edit",
                    "communication.voice.use",
                )) {
                    jdbc.update(
                        "insert into authorization_staff_permissions(staff_id,accommodation_id,permission_code) values (?,'comm-hotel',?)",
                        id,
                        permission,
                    )
                }
            }
            jdbc.update(
                "insert into requests(id,accommodation_id,room_id,reservation_id,category,content," +
                    "status,origin,owner_staff_id,created_at,updated_at) values ('comm-task','comm-hotel'," +
                    "'comm-room','comm-stay','house-keeping','Clean','claimed','manual','comm-staff',?,?)",
                java.sql.Timestamp.from(clock.now),
                java.sql.Timestamp.from(clock.now),
            )
            com.diid.stayflow.subscription.SubscribedPropertyFixture
                .assignExisting(jdbc)
            channel = create.execute(CreateChannelCommand(owner, "comm-hotel", "Internal")).id
        }

        private fun sendCommand(client: String = "client") = SendMessageCommand(staff, "comm-hotel", channel, client, "Hello")

        @Test fun `owner sends edits and replays internal messages with its own identity and display name`() {
            val command = sendCommand("owner-send").copy(actor = owner)
            val sent = send.execute(command)
            assertEquals("comm-owner", sent.senderOwnerId)
            assertEquals(null, sent.senderStaffId)
            assertEquals(null, sent.senderReservationId)
            assertEquals("Owner", sent.senderName)
            assertEquals(sent.id, send.execute(command).id)
            val edited = edit.execute(EditMessageCommand(owner, "comm-hotel", channel, sent.id, "Owner edit"))
            assertEquals("Owner edit", edited.body)
            assertEquals("comm-owner", edited.senderOwnerId)
            assertEquals(sent.id, send.execute(command).id)
            val preview =
                list
                    .execute(ListChannelsQuery(owner, "comm-hotel"))
                    .items
                    .single()
                    .lastMessage!!
            assertEquals("Owner", preview.senderName)
            assertEquals("comm-owner", preview.senderOwnerId)
            assertThrows(CommunicationOperationException::class.java) {
                edit.execute(EditMessageCommand(staff, "comm-hotel", channel, sent.id, "Impersonated"))
            }
            jdbc.update("update accommodation_owner set is_active=false where id='comm-owner'")
            assertThrows(CommunicationOperationException::class.java) { send.execute(command.copy(clientMessageId = "inactive")) }
        }

        @Test fun `owner and manager use voice without shifts while ordinary staff and foreign owners stay denied`() {
            val command =
                com.diid.stayflow.communication.application.command
                    .VoiceChannelCommand(owner, "comm-hotel", channel)
            val query =
                com.diid.stayflow.communication.application.query
                    .VoiceParticipantsQuery(owner, "comm-hotel", channel)
            assertEquals(0, voiceParticipants.execute(query).count)
            voiceOpen.execute(command)
            voiceOpen.execute(command)
            assertEquals(
                true,
                jdbc.queryForObject(
                    "select is_voice_open from communication_channels where id=?",
                    Boolean::class.java,
                    channel,
                ),
            )
            val joined = voiceJoin.execute(command)
            assertEquals("comm-owner", joined.session.ownerId)
            assertEquals(null, joined.session.staffId)
            assertEquals(joined.session.id, voiceJoin.execute(command).session.id)
            voiceSignal.execute(
                com.diid.stayflow.communication.application.command.SignalVoiceTransmissionCommand(
                    owner,
                    "comm-hotel",
                    channel,
                    joined.session.id,
                    true,
                ),
            )
            val manager = voiceJoin.execute(command.copy(actor = staff))
            val roster = voiceParticipants.execute(query)
            assertEquals(2, roster.count)
            assertEquals("Owner", roster.participants.single { it.ownerId != null }.name)
            assertEquals("comm-staff", roster.participants.single { it.staffId != null }.staffId)
            val sessionCommand =
                com.diid.stayflow.communication.application.command.VoiceSessionCommand(
                    owner,
                    "comm-hotel",
                    channel,
                    joined.session.id,
                )
            assertEquals("comm-owner", voiceHeartbeat.execute(sessionCommand).ownerId)
            assertThrows(CommunicationOperationException::class.java) {
                voiceLeave.execute(LeaveVoiceSessionCommand(sessionCommand.copy(actor = staff), null))
            }
            assertThrows(CommunicationOperationException::class.java) {
                voiceJoin.execute(command.copy(actor = owner.copy(id = "foreign-owner")))
            }
            assertThrows(CommunicationOperationException::class.java) { voiceJoin.execute(command.copy(actor = guest)) }
            jdbc.update("delete from authorization_staff_roles where staff_id='comm-staff'")
            assertThrows(CommunicationOperationException::class.java) { voiceJoin.execute(command.copy(actor = staff)) }
            assertEquals(1, voiceParticipants.execute(query).count)
            assertEquals("comm-owner", voiceLeave.execute(LeaveVoiceSessionCommand(sessionCommand, null)).ownerId)
            assertEquals(0, voiceParticipants.execute(query).count)
            assertEquals("comm-staff", manager.session.staffId)
        }

        @Test fun `a voice session keeps why it closed so a join the client gave up on differs from a normal leave`() {
            val command =
                com.diid.stayflow.communication.application.command
                    .VoiceChannelCommand(owner, "comm-hotel", channel)
            voiceOpen.execute(command)

            fun leaving(
                actor: CommunicationActorInput,
                sessionId: String,
                reason: String?,
            ) = LeaveVoiceSessionCommand(
                com.diid.stayflow.communication.application.command
                    .VoiceSessionCommand(actor, "comm-hotel", channel, sessionId),
                reason,
            )

            fun stored(sessionId: String) =
                jdbc.queryForObject("select end_reason from voice_sessions where id=?", String::class.java, sessionId)

            val abandoned = voiceJoin.execute(command.copy(actor = staff)).session.id
            assertEquals(null, stored(abandoned))
            voiceLeave.execute(leaving(staff, abandoned, "CONNECT_TIMEOUT"))
            assertEquals("CONNECT_TIMEOUT", stored(abandoned))
            assertEquals(VoiceEndReason.CONNECT_TIMEOUT, voiceSessions.find(abandoned)!!.endReason)

            val normal = voiceJoin.execute(command).session.id
            voiceLeave.execute(leaving(owner, normal, null))
            assertEquals("LEFT", stored(normal))

            val shutDown = voiceJoin.execute(command.copy(actor = staff)).session.id
            voiceClose.execute(command)
            assertEquals("VOICE_CLOSED", stored(shutDown))
            assertThrows(CommunicationOperationException::class.java) {
                voiceLeave.execute(leaving(staff, shutDown, "ACCESS_REVOKED"))
            }

            // The database constraint and the Kotlin enum list the same reasons.
            for (reason in VoiceEndReason.entries) {
                assertEquals(1, jdbc.update("update voice_sessions set end_reason=? where id=?", reason.name, abandoned), reason.name)
            }
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("update voice_sessions set end_reason='NOPE' where id=?", abandoned)
            }
        }

        @Test fun `concurrent same key sends persist one message and edit keeps retry identity`() {
            val start = CountDownLatch(1)
            val executor = Executors.newFixedThreadPool(2)
            try {
                val futures =
                    (1..2).map {
                        executor.submit<MessageResult> {
                            start.await()
                            send.execute(sendCommand())
                        }
                    }
                start.countDown()
                val results = futures.map { it.get(20, TimeUnit.SECONDS) }
                assertEquals(results[0].id, results[1].id)
                assertEquals(1, jdbc.queryForObject("select count(*) from communication_messages", Int::class.java))
                edit.execute(EditMessageCommand(staff, "comm-hotel", channel, results[0].id, "Edited"))
                jdbc.update(
                    "delete from authorization_staff_permissions where staff_id='comm-staff' and " +
                        "permission_code='communication.message.send'",
                )
                assertEquals("Edited", send.execute(sendCommand()).body)
                assertThrows(CommunicationOperationException::class.java) { send.execute(sendCommand().copy(body = "Other")) }
            } finally {
                executor.shutdownNow()
            }
        }

        /** [id] stays on the hotel's staff but loses the manager role, and is on a live shift: only the chat rule can refuse it. */
        private fun demoteToOrdinaryStaff(id: String) {
            jdbc.update("update authorization_staff_roles set role_code='receptionist' where staff_id=?", id)
            jdbc.update(
                "insert into staff_work_shifts(id,accommodation_id,staff_id,started_at,expected_end_at,created_at,updated_at) " +
                    "values(?,'comm-hotel',?,?,?,now(),now())",
                "shift-$id",
                id,
                java.sql.Timestamp.from(clock.now),
                java.sql.Timestamp.from(clock.now.plusSeconds(3600)),
            )
        }

        /** A second hotel with its own Owner and manager, to prove that administrator authority stops at the tenant. */
        private fun seedOtherHotel(): List<CommunicationActorInput> {
            val hash = passwords.passwordHash("correct-password-123")
            jdbc.update(
                "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at,updated_at) " +
                    "values ('comm-other-owner','comm-other-owner@example.test',?,'Other owner',true,now(),now())",
                LoginIdentityFixture.forEmail(jdbc, "comm-other-owner@example.test", hash),
            )
            jdbc.update(
                "insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) " +
                    "values ('comm-other-hotel','comm-other-owner','Other hotel','OTHR','test','active','EXTERNAL',now(),now())",
            )
            jdbc.update(
                "insert into accommodation_staffs(id,accommodation_id,email,name,is_active,role_codes,permission_codes,created_at," +
                    "updated_at) values ('comm-other-manager','comm-other-hotel','comm-other-manager@example.test','Other manager'," +
                    "true,ARRAY[]::text[],ARRAY[]::text[],now(),now())",
            )
            jdbc.update(
                "insert into auth_staff_credentials(staff_id,accommodation_id,login_identity_id,created_at,updated_at) " +
                    "values ('comm-other-manager','comm-other-hotel',?,now(),now())",
                LoginIdentityFixture.forStaff(jdbc, "comm-other-manager", hash),
            )
            jdbc.update(
                "insert into authorization_staff_access(staff_id,accommodation_id,revision,created_at,updated_at) " +
                    "values ('comm-other-manager','comm-other-hotel',1,now(),now())",
            )
            jdbc.update(
                "insert into authorization_staff_roles(staff_id,accommodation_id,role_code) " +
                    "values ('comm-other-manager','comm-other-hotel','manager')",
            )
            return listOf(
                CommunicationActorInput("OWNER", "comm-other-owner", null),
                CommunicationActorInput("STAFF", "comm-other-manager", "comm-other-hotel"),
            )
        }

        @Test fun `a hotel's Owner and managers read and send in its task chat while other staff and other hotels are refused`() {
            val id = ensure.execute(EnsureTaskChannelCommand("comm-task", "comm-hotel", "Guest task"))
            val manager = staff.copy(id = "comm-outsider")
            val bytes =
                ByteArrayOutputStream()
                    .also { ImageIO.write(BufferedImage(1, 1, BufferedImage.TYPE_INT_RGB), "png", it) }
                    .toByteArray()
            val sent =
                send.execute(
                    SendMessageCommand(
                        guest,
                        "comm-hotel",
                        id,
                        "guest-message",
                        "Please help",
                        listOf(MessageUpload(bytes, "image/png", "p.png")),
                    ),
                )
            // Neither the Owner nor the manager holds the request, yet both see everything the guest and the assignee wrote.
            for (administrator in listOf(owner, manager)) {
                assertEquals(id, read.execute(ChannelCommand(administrator, "comm-hotel", id)).id)
                assertEquals(1, messages.execute(ListMessagesQuery(administrator, "comm-hotel", id)).size)
                val attachment = sent.attachments.single()
                assertArrayEquals(
                    bytes,
                    media
                        .execute(
                            ReadMessageMediaQuery(administrator, "comm-hotel", id, sent.id, attachment.id),
                        ).content()
                        .use { it.readBytes() },
                )
                assertEquals(
                    listOf(id),
                    list.execute(ListChannelsQuery(administrator, "comm-hotel", taskId = "comm-task")).items.map { it.id },
                )
            }
            val byManager = send.execute(SendMessageCommand(manager, "comm-hotel", id, "manager-message", "On our way"))
            val byOwner = send.execute(SendMessageCommand(owner, "comm-hotel", id, "owner-message", "Thank you"))
            assertEquals("comm-outsider" to null, byManager.senderStaffId to byManager.senderOwnerId)
            assertEquals(null to "comm-owner", byOwner.senderStaffId to byOwner.senderOwnerId)
            // The guest reads the hotel's answers on its own request chat; the fixed test clock leaves the order open.
            assertEquals(
                setOf("guest-message", "manager-message", "owner-message"),
                messages.execute(ListMessagesQuery(guest, "comm-hotel", id)).map { it.clientMessageId }.toSet(),
            )
            // A finished request keeps its history readable for them and refuses new messages.
            jdbc.update("update requests set status='completed' where id='comm-task'")
            assertEquals(3, messages.execute(ListMessagesQuery(owner, "comm-hotel", id)).size)
            for (administrator in listOf(owner, manager)) {
                val refusal =
                    assertThrows(CommunicationOperationException::class.java) {
                        send.execute(SendMessageCommand(administrator, "comm-hotel", id, "late-${administrator.id}", "Too late"))
                    }
                assertEquals(CommunicationOperationFailureKind.CONFLICT, refusal.kind)
            }
            // Their authority is the hotel's: not an ordinary colleague's, not another hotel's Owner or manager.
            demoteToOrdinaryStaff("comm-outsider")
            for (denied in listOf(manager) + seedOtherHotel()) {
                val refusal =
                    assertThrows(CommunicationOperationException::class.java) { read.execute(ChannelCommand(denied, "comm-hotel", id)) }
                assertEquals(CommunicationOperationFailureKind.FORBIDDEN, refusal.kind, denied.toString())
                assertThrows(CommunicationOperationException::class.java) { messages.execute(ListMessagesQuery(denied, "comm-hotel", id)) }
                assertThrows(CommunicationOperationException::class.java) {
                    send.execute(SendMessageCommand(denied, "comm-hotel", id, "denied-${denied.id}", "No"))
                }
                assertThrows(CommunicationOperationException::class.java) {
                    list.execute(ListChannelsQuery(denied, "comm-hotel", taskId = "comm-task"))
                }
            }
        }

        @Test fun `the channel directory lists the chats a user takes part in, not every guest chat of the hotel`() {
            val id = ensure.execute(EnsureTaskChannelCommand("comm-task", "comm-hotel", "Guest task"))
            val manager = staff.copy(id = "comm-outsider")
            assertTrue(list.execute(ListChannelsQuery(staff, "comm-hotel")).items.any { it.id == id })
            for (administrator in listOf(owner, manager)) {
                val directory = list.execute(ListChannelsQuery(administrator, "comm-hotel")).items.map { it.id }
                assertTrue(channel in directory)
                assertFalse(id in directory)
            }
        }

        @Test fun `task chat restricts non-participating staff and immediately freezes on terminal task`() {
            val id = ensure.execute(EnsureTaskChannelCommand("comm-task", "comm-hotel", "Guest task"))
            assertEquals(id, ensure.execute(EnsureTaskChannelCommand("comm-task", "comm-hotel", "Guest task")))
            val sent = send.execute(SendMessageCommand(guest, "comm-hotel", id, "guest-message", "Please help"))
            read.execute(ChannelCommand(staff, "comm-hotel", id))
            demoteToOrdinaryStaff("comm-outsider")
            assertThrows(CommunicationOperationException::class.java) {
                read.execute(ChannelCommand(staff.copy(id = "comm-outsider"), "comm-hotel", id))
            }
            jdbc.update("update requests set status='completed' where id='comm-task'")
            assertThrows(
                CommunicationOperationException::class.java,
            ) { edit.execute(EditMessageCommand(guest, "comm-hotel", id, sent.id, "changed")) }
            archive.execute(ArchiveTaskChannelCommand("comm-task", "comm-hotel"))
            assertEquals(sent.id, send.execute(SendMessageCommand(guest, "comm-hotel", id, "guest-message", "Please help")).id)
            assertThrows(CommunicationOperationException::class.java) {
                send.execute(SendMessageCommand(guest, "comm-hotel", id, "new-message", "Too late"))
            }
            assertEquals(1, messages.execute(ListMessagesQuery(guest, "comm-hotel", id)).size)
            jdbc.update("update reservations set expires_at=? where id='comm-stay'", java.sql.Timestamp.from(clock.now))
            assertThrows(CommunicationOperationException::class.java) { read.execute(ChannelCommand(guest, "comm-hotel", id)) }
        }

        @Test fun `surrounding transaction rollback removes message row and stored media`() {
            var key: String? = null
            val bytes =
                ByteArrayOutputStream()
                    .also {
                        ImageIO.write(
                            BufferedImage(1, 1, BufferedImage.TYPE_INT_RGB),
                            "png",
                            it,
                        )
                    }.toByteArray()
            assertThrows(IllegalStateException::class.java) {
                TransactionTemplate(transactions).executeWithoutResult {
                    send.execute(sendCommand().copy(attachments = listOf(MessageUpload(bytes, "image/png", "photo.png"))))
                    key = jdbc.queryForObject("select storage_key from communication_message_attachments", String::class.java)
                    error("rollback outer task")
                }
            }
            assertEquals(0, jdbc.queryForObject("select count(*) from communication_messages", Int::class.java))
            assertNotNull(key)
            assertThrows(RuntimeException::class.java) { storage.read(key!!) }
        }

        @Test fun `media download authorization follows task participation, hotel administration and reservation expiry`() {
            val id = ensure.execute(EnsureTaskChannelCommand("comm-task", "comm-hotel", "Task"))
            val bytes =
                ByteArrayOutputStream()
                    .also {
                        ImageIO.write(
                            BufferedImage(1, 1, BufferedImage.TYPE_INT_RGB),
                            "png",
                            it,
                        )
                    }.toByteArray()
            val message =
                send.execute(
                    SendMessageCommand(guest, "comm-hotel", id, "media", null, listOf(MessageUpload(bytes, "image/png", "photo.png"))),
                )
            val query = ReadMessageMediaQuery(staff, "comm-hotel", id, message.id, message.attachments.single().id)
            assertArrayEquals(bytes, media.execute(query).content().use { it.readBytes() })
            assertArrayEquals(bytes, media.execute(query.copy(actor = owner)).content().use { it.readBytes() })
            demoteToOrdinaryStaff("comm-outsider")
            assertThrows(
                CommunicationOperationException::class.java,
            ) { media.execute(query.copy(actor = staff.copy(id = "comm-outsider"))) }
            assertThrows(CommunicationOperationException::class.java) { media.execute(query.copy(channelId = channel)) }
        }

        @Test fun `staff channel audit joins mutation transaction and owner is never fabricated as staff`() {
            assertEquals(0, jdbc.queryForObject("select count(*) from staff_activities where target_type='CHANNEL'", Int::class.java))
            val created = create.execute(CreateChannelCommand(staff, "comm-hotel", "Staff-created"))
            val row = jdbc.queryForMap("select staff_id, target_id, action from staff_activities where target_type='CHANNEL'")
            assertEquals("comm-staff", row["staff_id"])
            assertEquals(created.id, row["target_id"])
            assertEquals("communication.channel.create", row["action"])
            activity.fail = true
            assertThrows(CommunicationOperationException::class.java) {
                updateChannel.execute(UpdateChannelCommand(staff, "comm-hotel", created.id, "Should roll back", null, 0))
            }
            assertEquals("Staff-created", read.execute(ChannelCommand(staff, "comm-hotel", created.id)).name)
            assertThrows(
                CommunicationOperationException::class.java,
            ) { archiveChannel.execute(ChannelCommand(staff, "comm-hotel", created.id)) }
            assertTrue(read.execute(ChannelCommand(staff, "comm-hotel", created.id)).active)
            assertEquals(1, jdbc.queryForObject("select count(*) from staff_activities where target_type='CHANNEL'", Int::class.java))
        }

        @Test fun `task terminal transaction wins channel lock and prevents a waiting new message`() {
            val id = ensure.execute(EnsureTaskChannelCommand("comm-task", "comm-hotel", "Guest task"))
            val blocked = CountDownLatch(1)
            val executor = Executors.newSingleThreadExecutor()
            var pending: Future<MessageResult>? = null
            try {
                TransactionTemplate(transactions).executeWithoutResult {
                    jdbc.queryForList("select id from requests where id='comm-task' for update")
                    jdbc.queryForList("select id from communication_channels where id=? for update", id)
                    jdbc.update("update requests set status='completed' where id='comm-task'")
                    jdbc.update("update communication_channels set is_active=false where id=?", id)
                    channelsForTest.beforeLock = blocked
                    pending =
                        executor.submit<MessageResult> { send.execute(SendMessageCommand(guest, "comm-hotel", id, "racing", "Too late")) }
                    assertTrue(blocked.await(10, TimeUnit.SECONDS))
                }
                val failure = assertThrows(ExecutionException::class.java) { pending!!.get(10, TimeUnit.SECONDS) }
                assertEquals(CommunicationOperationFailureKind.CONFLICT, (failure.cause as CommunicationOperationException).kind)
                assertEquals(0, jdbc.queryForObject("select count(*) from communication_messages where channel_id=?", Int::class.java, id))
            } finally {
                channelsForTest.beforeLock = null
                executor.shutdownNow()
            }
        }

        @Test fun `message page loads attachments with a bounded statement count`() {
            val bytes =
                ByteArrayOutputStream()
                    .also {
                        ImageIO.write(
                            BufferedImage(1, 1, BufferedImage.TYPE_INT_RGB),
                            "png",
                            it,
                        )
                    }.toByteArray()
            repeat(
                3,
            ) { index ->
                send.execute(
                    sendCommand("batch-$index").copy(attachments = listOf(MessageUpload(bytes, "image/png", "photo.png"))),
                )
            }
            val stats = entityManagerFactory.unwrap(SessionFactory::class.java).statistics
            stats.isStatisticsEnabled = true
            try {
                stats.clear()
                val page = work.execute { repository.list(channel, null, 50) }
                assertEquals(3, page.size)
                assertTrue(page.all { it.attachments.size == 1 })
                assertTrue(stats.prepareStatementCount in 1L..2L, "Message page used ${stats.prepareStatementCount} statements")
            } finally {
                stats.isStatisticsEnabled = false
            }
        }

        @Test fun `concurrent send and channel management keep a consistent FK lock order`() {
            val executor = Executors.newFixedThreadPool(2)
            try {
                for (operation in listOf("rename", "archive")) {
                    val target = create.execute(CreateChannelCommand(owner, "comm-hotel", "Before $operation"))
                    val sendLocked = CountDownLatch(1)
                    val continueSend = CountDownLatch(1)
                    val managementAtLock = CountDownLatch(1)
                    channelsForTest.afterNextLock = sendLocked to continueSend
                    try {
                        val sending =
                            executor.submit<MessageResult> {
                                send.execute(
                                    sendCommand("fk-$operation").copy(channelId = target.id),
                                )
                            }
                        assertTrue(sendLocked.await(10, TimeUnit.SECONDS))
                        channelsForTest.beforeLock = managementAtLock
                        val managing =
                            executor.submit<ChannelResult> {
                                if (operation ==
                                    "rename"
                                ) {
                                    updateChannel.execute(UpdateChannelCommand(staff, "comm-hotel", target.id, "Renamed", null, 0))
                                } else {
                                    archiveChannel.execute(ChannelCommand(staff, "comm-hotel", target.id))
                                }
                            }
                        assertTrue(managementAtLock.await(10, TimeUnit.SECONDS))
                        // Management has passed its authorization preflight and is waiting for
                        // the channel. It must not hold an accommodation/profile FOR UPDATE
                        // lock that blocks the sender's message FK insertion.
                        continueSend.countDown()
                        assertEquals("Hello", sending.get(10, TimeUnit.SECONDS).body)
                        val managed = managing.get(10, TimeUnit.SECONDS)
                        if (operation == "rename") assertEquals("Renamed", managed.name) else assertFalse(managed.active)
                    } finally {
                        continueSend.countDown()
                        channelsForTest.beforeLock = null
                        channelsForTest.afterNextLock = null
                    }
                }
            } finally {
                executor.shutdownNow()
            }
        }

        private fun loginStaff(id: String = "comm-staff"): String = login("STAFF", "$id@example.test", "comm-hotel")

        private fun loginOwner(): String = login("OWNER", "comm-owner@example.test", null)

        private fun login(
            type: String,
            email: String,
            accommodationId: String?,
        ): String {
            val credentials =
                mapOf("type" to type, "email" to email, "password" to "correct-password-123", "accommodationId" to accommodationId)
            val challenge = authentication("otp/request", credentials)["challengeId"].asText()
            return authentication("otp/verify", mapOf("challengeId" to challenge, "code" to mail.code(email)))["accessToken"].asText()
        }

        private fun authentication(
            route: String,
            body: Any,
        ): JsonNode {
            val response =
                mvc
                    .perform(
                        post("/api/authentication/$route").contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(body)),
                    ).andReturn()
                    .response
            assertEquals(200, response.status, response.contentAsString)
            return json.readTree(response.contentAsString)
        }

        private fun guestToken(): String =
            guestQr
                .execute(
                    com.diid.stayflow.booking.application.command.GenerateReservationQrCommand(
                        com.diid.stayflow.booking.domain.model.ReservationActor(
                            com.diid.stayflow.booking.domain.model.ReservationActorKind.OWNER,
                            "comm-owner",
                            null,
                        ),
                        "comm-hotel",
                        "comm-stay",
                    ),
                ).accessToken

        @Test fun `guest bearer HTTP resolves task chat uploads and denies other actors and expired stay`() {
            val id = ensure.execute(EnsureTaskChannelCommand("comm-task", "comm-hotel", "Guest task"))
            val token = guestToken()
            val lookup = mvc.perform(get(base).param("taskId", "comm-task").header("Authorization", "Bearer $token")).andReturn().response
            assertEquals(200, lookup.status, lookup.contentAsString)
            assertEquals(id, json.readTree(lookup.contentAsString)["items"][0]["id"].asText())
            val bytes =
                ByteArrayOutputStream()
                    .also {
                        ImageIO.write(
                            BufferedImage(1, 1, BufferedImage.TYPE_INT_RGB),
                            "png",
                            it,
                        )
                    }.toByteArray()
            val upload =
                org.springframework.mock.web
                    .MockMultipartFile("files", "photo.png", "image/png", bytes)
            val request =
                org.springframework.mock.web.MockMultipartFile(
                    "message",
                    "",
                    "application/json",
                    """{"clientMessageId":"guest-http","body":"photo"}""".toByteArray(),
                )
            val sent =
                mvc
                    .perform(
                        multipart("$base/$id/messages").file(upload).file(request).header("Authorization", "Bearer $token"),
                    ).andReturn()
                    .response
            assertEquals(200, sent.status, sent.contentAsString)
            val message = json.readTree(sent.contentAsString)
            val path = "$base/$id/messages/${message["id"].asText()}/attachments/${message["attachments"][0]["id"].asText()}"
            val download = mvc.perform(get(path).header("Authorization", "Bearer $token")).andReturn().response
            assertEquals(200, download.status, download.contentAsString)
            assertArrayEquals(bytes, download.contentAsByteArray)
            assertEquals("bytes", download.getHeader("Accept-Ranges"))

            // The iOS video player first asks for a byte range and gives up on a whole-file 200 answer.
            fun ranged(range: String) =
                mvc.perform(get(path).header("Authorization", "Bearer $token").header("Range", range)).andReturn().response
            val part = ranged("bytes=1-3")
            assertEquals(206, part.status)
            assertEquals("bytes 1-3/${bytes.size}", part.getHeader("Content-Range"))
            assertEquals("3", part.getHeader("Content-Length"))
            assertArrayEquals(bytes.copyOfRange(1, 4), part.contentAsByteArray)
            val beyond = ranged("bytes=${bytes.size}-")
            assertEquals(416, beyond.status)
            assertEquals("bytes */${bytes.size}", beyond.getHeader("Content-Range"))
            val changed =
                mvc
                    .perform(
                        patch(
                            "$base/$id/messages/${message["id"].asText()}",
                        ).header(
                            "Authorization",
                            "Bearer $token",
                        ).contentType(MediaType.APPLICATION_JSON)
                            .content("""{"body":"updated"}"""),
                    ).andReturn()
                    .response
            assertEquals(200, changed.status, changed.contentAsString)
            val forbidden = mvc.perform(get("$base/$channel").header("Authorization", "Bearer $token")).andReturn().response
            assertEquals(403, forbidden.status, forbidden.contentAsString)
            val crossScope =
                mvc
                    .perform(
                        get("/api/communication/accommodations/other/channels/$id").header("Authorization", "Bearer $token"),
                    ).andReturn()
                    .response
            assertTrue(crossScope.status in setOf(403, 404), crossScope.contentAsString)
            jdbc.update("update reservations set expires_at=? where id='comm-stay'", java.sql.Timestamp.from(clock.now))
            val expired = mvc.perform(get(path).header("Authorization", "Bearer $token")).andReturn().response
            assertEquals(401, expired.status, expired.contentAsString)
        }

        @Test fun `HTTP opens a task chat, its history and its stream to the hotel's manager and Owner but not to ordinary staff`() {
            val id = ensure.execute(EnsureTaskChannelCommand("comm-task", "comm-hotel", "Guest task"))
            send.execute(SendMessageCommand(guest, "comm-hotel", id, "guest-message", "Please help"))
            val manager = loginStaff("comm-outsider")
            val hotelOwner = loginOwner()
            for (token in listOf(manager, hotelOwner)) {
                val lookup =
                    mvc
                        .perform(
                            get(base).param("taskId", "comm-task").header("Authorization", "Bearer $token"),
                        ).andReturn()
                        .response
                assertEquals(200, lookup.status, lookup.contentAsString)
                assertEquals(id, json.readTree(lookup.contentAsString)["items"][0]["id"].asText())
                val sent =
                    mvc
                        .perform(
                            post("$base/$id/messages")
                                .header("Authorization", "Bearer $token")
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("""{"clientMessageId":"http-${token.takeLast(8)}","body":"On our way"}"""),
                        ).andReturn()
                        .response
                assertEquals(200, sent.status, sent.contentAsString)
                val page = mvc.perform(get("$base/$id/messages").header("Authorization", "Bearer $token")).andReturn().response
                assertEquals(200, page.status, page.contentAsString)
                assertTrue(json.readTree(page.contentAsString).any { it["body"].asText() == "Please help" })
                val stream = mvc.perform(get("$base/$id/stream").header("Authorization", "Bearer $token")).andReturn()
                assertTrue(stream.request.isAsyncStarted)
            }
            // The same token loses the chat with the role: authority follows the current membership.
            demoteToOrdinaryStaff("comm-outsider")
            val denied =
                listOf(
                    get(base).param("taskId", "comm-task"),
                    get("$base/$id/messages"),
                    get("$base/$id/stream"),
                    post(
                        "$base/$id/messages",
                    ).contentType(MediaType.APPLICATION_JSON).content("""{"clientMessageId":"denied","body":"No"}"""),
                ).map {
                    mvc
                        .perform(it.header("Authorization", "Bearer $manager"))
                        .andReturn()
                        .response.status
                }
            assertEquals(listOf(403, 403, 403, 403), denied)
        }

        private fun startCommunicationShift() {
            jdbc.update(
                "insert into staff_work_shifts(id,accommodation_id,staff_id,started_at," +
                    "expected_end_at,created_at,updated_at) values('comm-shift','comm-hotel','comm-staff',?,?,now(),now())",
                java.sql.Timestamp.from(clock.now),
                java.sql.Timestamp.from(clock.now.plusSeconds(3600)),
            )
        }

        @Test fun `SSE authenticates before opening and revokes ordinary staff stream on permission change`() {
            jdbc.update("update authorization_staff_roles set role_code='receptionist' where staff_id='comm-staff'")
            startCommunicationShift()
            val anonymous = mvc.perform(get("$base/$channel/stream")).andReturn().response
            assertTrue(anonymous.status in setOf(401, 403))
            val token = loginStaff()
            val stream = mvc.perform(get("$base/$channel/stream").header("Authorization", "Bearer $token")).andReturn()
            assertTrue(stream.request.isAsyncStarted)
            assertTrue(stream.response.contentAsString.contains("event:resync"))
            assertTrue(stream.response.contentAsString.contains("\"channelId\":\"$channel\""))
            assertEquals(30 * 60 * 1000L, requireNotNull(stream.request.asyncContext).timeout)
            jdbc.update(
                "delete from authorization_staff_permissions where staff_id='comm-staff' and permission_code='communication.channel.read'",
            )
            streamPulse.execute()
            assertNull(stream.getAsyncResult(1000))
            val denied = mvc.perform(get("$base/$channel/stream").header("Authorization", "Bearer $token")).andReturn().response
            assertEquals(403, denied.status)
        }

        @Test fun `manager SSE retains tenant authority after grant removal and loses it with the current role`() {
            // Keep duty valid after demotion so missing channel.read is the reason the same token loses access.
            startCommunicationShift()
            val token = loginStaff()
            val stream = mvc.perform(get("$base/$channel/stream").header("Authorization", "Bearer $token")).andReturn()
            assertTrue(stream.request.isAsyncStarted)
            jdbc.update(
                "delete from authorization_staff_permissions where staff_id='comm-staff' and permission_code='communication.channel.read'",
            )
            streamPulse.execute()
            assertThrows(IllegalStateException::class.java) { stream.getAsyncResult(100) }
            jdbc.update("update authorization_staff_roles set role_code='receptionist' where staff_id='comm-staff'")
            streamPulse.execute()
            assertNull(stream.getAsyncResult(1000))
            val denied = mvc.perform(get("$base/$channel/stream").header("Authorization", "Bearer $token")).andReturn().response
            assertEquals(403, denied.status)
        }

        @Test fun `channel list and read count every message and keep the newest send time`() {
            // R6-web-16: one grouped read per page; an empty channel counts zero with no last message.
            val quiet = create.execute(CreateChannelCommand(owner, "comm-hotel", "Quiet")).id
            send.execute(sendCommand("first"))
            clock.now = clock.now.plusSeconds(90)
            val last = send.execute(sendCommand("second")).createdAt
            val page = list.execute(ListChannelsQuery(owner, "comm-hotel"))
            val counts = page.items.associate { it.id to (it.messageCount to it.lastMessageAt) }
            assertEquals(2L to last, counts[channel])
            assertEquals(0L to null, counts[quiet])
            assertEquals(2L, read.execute(ChannelCommand(owner, "comm-hotel", channel)).messageCount)
            assertEquals(
                2L to last,
                updateChannel.execute(UpdateChannelCommand(owner, "comm-hotel", channel, "Renamed", null, 0)).let {
                    it.messageCount to it.lastMessageAt
                },
            )
            val token = loginStaff()
            val listed = mvc.perform(get(base).header("Authorization", "Bearer $token")).andReturn().response
            assertEquals(200, listed.status, listed.contentAsString)
            val rows = json.readTree(listed.contentAsString)["items"].associateBy { it["id"].asText() }
            assertEquals(2, rows.getValue(channel)["messageCount"].asLong())
            assertEquals(last, Instant.parse(rows.getValue(channel)["lastMessageAt"].asText()))
            assertEquals(0, rows.getValue(quiet)["messageCount"].asLong())
            assertTrue(rows.getValue(quiet)["lastMessageAt"].isNull)
        }

        @Test fun `HTTP maps requests responses authentication and no message delete route`() {
            val token = loginStaff()
            val response =
                mvc
                    .perform(
                        post(
                            "$base/$channel/messages",
                        ).header(
                            "Authorization",
                            "Bearer $token",
                        ).contentType(MediaType.APPLICATION_JSON)
                            .content("""{"clientMessageId":"http","body":"hello"}"""),
                    ).andReturn()
                    .response
            assertEquals(200, response.status, response.contentAsString)
            val message = json.readTree(response.contentAsString)
            assertEquals("Staff", message["senderName"].asText())
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from authorization_staff_permissions where staff_id='comm-staff' and " +
                        "permission_code='staff.account.read'",
                    Int::class.java,
                ),
            )
            jdbc.update("update accommodation_staffs set name='Renamed colleague' where id='comm-staff'")
            val changed =
                mvc
                    .perform(
                        patch(
                            "$base/$channel/messages/${message["id"].asText()}",
                        ).header(
                            "Authorization",
                            "Bearer $token",
                        ).contentType(MediaType.APPLICATION_JSON)
                            .content("""{"body":"updated"}"""),
                    ).andReturn()
                    .response
            assertEquals(200, changed.status, changed.contentAsString)
            assertEquals("Renamed colleague", json.readTree(changed.contentAsString)["senderName"].asText())
            val retry =
                mvc
                    .perform(
                        post(
                            "$base/$channel/messages",
                        ).header(
                            "Authorization",
                            "Bearer $token",
                        ).contentType(MediaType.APPLICATION_JSON)
                            .content("""{"clientMessageId":"http","body":"hello"}"""),
                    ).andReturn()
                    .response
            assertEquals(200, retry.status, retry.contentAsString)
            assertEquals("Renamed colleague", json.readTree(retry.contentAsString)["senderName"].asText())
            val page = mvc.perform(get("$base/$channel/messages").header("Authorization", "Bearer $token")).andReturn().response
            assertEquals(200, page.status, page.contentAsString)
            assertEquals("Renamed colleague", json.readTree(page.contentAsString)[0]["senderName"].asText())
            val listed = mvc.perform(get(base).header("Authorization", "Bearer $token")).andReturn().response
            assertEquals(200, listed.status, listed.contentAsString)
            val preview = json.readTree(listed.contentAsString)["items"].first { it["id"].asText() == channel }["lastMessage"]
            assertEquals("updated", preview["body"].asText())
            assertEquals("Renamed colleague", preview["senderName"].asText())
            assertFalse(message.has("originalPayloadHash"))
            assertFalse(message.has("storageKey"))
            val deletion =
                mvc
                    .perform(
                        delete("$base/$channel/messages/${message["id"].asText()}").header("Authorization", "Bearer $token"),
                    ).andReturn()
                    .response
            assertTrue(deletion.status in setOf(403, 405), deletion.contentAsString)
        }
    }
