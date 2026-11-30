package com.diid.stayflow.support

import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.shared.testing.CapturedVerificationEmail
import com.diid.stayflow.shared.testing.CapturingMailSender
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import jakarta.mail.Message
import jakarta.mail.internet.InternetAddress
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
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
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor
import org.springframework.test.annotation.DirtiesContext
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.AbstractMockHttpServletRequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put
import java.util.Base64
import java.util.UUID
import java.util.concurrent.atomic.AtomicInteger

/**
 * A hotel ticket reaches whoever handles it, in the Console and by mail, and its Owner hears the handler's replies in
 * the Console: through the real routing, notification, after-commit mail and open-count stack on Postgres.
 */
@SpringBootTest(properties = ["staff.work-shift.expiry-enabled=false"])
@AutoConfigureMockMvc
@Import(SupportTicketNoticesPostgresIntegrationTest.TestAdapters::class, CapturedVerificationEmail.Adapters::class)
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@Tag("integration")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class SupportTicketNoticesPostgresIntegrationTest
    @Autowired
    constructor(
        private val mvc: MockMvc,
        private val json: ObjectMapper,
        private val mail: CapturedVerificationEmail,
        private val jdbc: JdbcTemplate,
        private val passwords: PasswordHasher,
        private val smtp: CapturingMailSender,
        @param:Qualifier("mailExecutor") private val mailThread: ThreadPoolTaskExecutor,
    ) {
        @TestConfiguration(proxyBeanMethods = false)
        class TestAdapters {
            /** Ticket mail runs through the real after-commit and MIME adapters, ending here instead of SMTP. */
            @Bean @Primary
            fun ticketNoticesTestMailSender() = CapturingMailSender()
        }

        companion object {
            private val schema = "ticket_notices_" + UUID.randomUUID().toString().replace("-", "")
            private val supportMediaRoot =
                java.nio.file.Files
                    .createTempDirectory("ticket-notices-integration-")
            private val runs = AtomicInteger()

            @JvmStatic @DynamicPropertySource
            fun properties(registry: DynamicPropertyRegistry) {
                registry.add("support.media.root") { supportMediaRoot.toString() }
                registry.add("communication.media.root") { supportMediaRoot.resolve("conversation").toString() }
                registry.add("spring.datasource.url") {
                    val url = System.getenv("AUTH_TEST_DATABASE_URL")
                    url + (if (url.contains('?')) "&" else "?") + "currentSchema=$schema"
                }
                registry.add("spring.flyway.schemas") { schema }
                registry.add("spring.flyway.default-schema") { schema }
                registry.add("spring.datasource.username") { System.getenv("AUTH_TEST_DATABASE_USERNAME") }
                registry.add("spring.datasource.password") { System.getenv("AUTH_TEST_DATABASE_PASSWORD") }
                registry.add("authentication.access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 1 }) }
                registry.add("authentication.guest-access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 2 }) }
                registry.add("reservation.guest-access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 2 }) }
                registry.add("reservation.guest-app-url") { "https://guest.example.test/" }
                registry.add("authentication.secret-pepper") { Base64.getEncoder().encodeToString(ByteArray(32) { 3 }) }
            }
        }

        @AfterAll fun dropSchema() {
            jdbc.execute("drop schema if exists $schema cascade")
            java.nio.file.Files.walk(supportMediaRoot).use { paths ->
                paths.sorted(java.util.Comparator.reverseOrder()).forEach {
                    java.nio.file.Files
                        .deleteIfExists(it)
                }
            }
        }

        private val password = "correct-password-123"
        private lateinit var run: String
        private lateinit var admin: String
        private lateinit var secondAdmin: String
        private lateinit var agency: String
        private lateinit var owner: String
        private lateinit var directOwner: String
        private lateinit var hotel: String
        private lateinit var direct: String

        private val agencyMail get() = "agency-$run@example.test"
        private val adminMails get() = listOf("admin-$run@example.test", "admin2-$run@example.test")
        private val hotelName get() = "HOTEL$run"
        private val directName get() = "DIRECT$run"

        /** Mail still queued on the support mail thread would land after a plain clear, so let it finish first. */
        private fun forgetMail() {
            drain()
            smtp.messages.clear()
        }

        private fun call(
            request: AbstractMockHttpServletRequestBuilder<*>,
            token: String? = null,
            body: Any? = null,
            status: Int = 200,
        ): JsonNode {
            if (token != null) request.header("Authorization", "Bearer $token")
            if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body))
            val response = mvc.perform(request).andReturn().response
            assertEquals(status, response.status, response.contentAsString)
            return if (response.contentAsString.isBlank()) json.nullNode() else json.readTree(response.contentAsString)
        }

        private fun signIn(
            type: String,
            email: String,
        ): String {
            val credentials = mapOf("type" to type, "email" to email, "password" to password)
            val challenge = call(post("/api/authentication/otp/request"), body = credentials)["challengeId"].asText()
            val proof = mapOf("challengeId" to challenge, "code" to mail.code(email))
            return call(post("/api/authentication/otp/verify"), body = proof)["accessToken"].asText()
        }

        private fun customer(
            code: String,
            email: String,
        ) = mapOf(
            "accommodation" to mapOf("name" to code, "code" to code, "type" to "hotel"),
            "customer" to mapOf("name" to "Owner", "email" to email, "password" to password),
        )

        @BeforeEach fun seed() {
            run = runs.incrementAndGet().toString()
            // Only this run's Admins are active, so "every active Admin" is exactly these two.
            jdbc.update("update admins set is_active=false")
            val hash = passwords.passwordHash(password)
            jdbc.update(
                "insert into admins(id,name,email,password_hash,role,created_at,updated_at) values " +
                    "('admin-$run','Admin','admin-$run@example.test',?,'test-only',now(),now())," +
                    "('admin2-$run','Second','admin2-$run@example.test',?,'test-only',now(),now())",
                hash,
                hash,
            )
            admin = signIn("ADMIN", "admin-$run@example.test")
            secondAdmin = signIn("ADMIN", "admin2-$run@example.test")
            jdbc.update(
                "insert into admins(id,name,email,password_hash,role,is_active,created_at,updated_at) values " +
                    "('off-$run','Off','off-$run@example.test',?,'test-only',false,now(),now())",
                hash,
            )
            call(
                post("/api/agency/organizations"),
                admin,
                mapOf("name" to "Agency $run", "email" to agencyMail, "password" to password),
                201,
            )
            agency = signIn("AGENCY", agencyMail)
            hotel = call(post("/api/property/accommodations"), agency, customer(hotelName, "owner-$run@example.test"), 201)["id"].asText()
            owner = signIn("OWNER", "owner-$run@example.test")
            direct =
                call(post("/api/property/accommodations"), agency, customer(directName, "direct-$run@example.test"), 201)["id"].asText()
            jdbc.update("update accommodations set agency_id=null where id=?", direct)
            directOwner = signIn("OWNER", "direct-$run@example.test")
            drain()
            smtp.messages.clear()
        }

        private fun open(
            token: String,
            at: String,
            category: String = "BUG",
        ) = call(
            post("/api/support/accommodations/$at/tickets"),
            token,
            mapOf("category" to category, "content" to "The lift is stuck."),
            201,
        )

        private fun reply(
            token: String,
            at: String,
            ticket: String,
            internal: Boolean = false,
        ) = call(
            post("/api/support/accommodations/$at/tickets/$ticket/messages"),
            token,
            mapOf("content" to "Please send a photo.", "internal" to internal),
            201,
        )

        private fun status(
            token: String,
            at: String,
            ticket: String,
            value: String,
        ) = call(put("/api/support/accommodations/$at/tickets/$ticket/status"), token, mapOf("status" to value))

        private fun transfer(
            token: String,
            at: String,
            ticket: String,
            party: String,
        ) = call(put("/api/support/accommodations/$at/tickets/$ticket/handling-party"), token, mapOf("handlingParty" to party))

        private fun kinds(
            path: String,
            token: String,
            ticket: String,
            ticketField: String = "ticketId",
        ) = call(get(path), token)["items"].filter { it.path(ticketField).asText() == ticket }.map { it["kind"].asText() }.sorted()

        private fun sorted(vararg kinds: String) = kinds.sorted()

        private fun agencyKinds(ticket: String) = kinds("/api/notification/agency/notifications", agency, ticket, "targetId")

        private fun adminKinds(
            token: String,
            ticket: String,
        ) = kinds("/api/notification/admin/notifications", token, ticket)

        private fun ownerNotices(
            token: String,
            at: String,
            ticket: String,
        ) = call(
            get("/api/notification/accommodations/$at/notifications"),
            token,
        )["items"].filter { it.path("ticketId").asText() == ticket }

        /** Mail leaves on the support mail thread after commit; wait until it is idle before reading what was sent. */
        private fun drain() {
            val deadline = System.nanoTime() + 10_000_000_000
            val pool = mailThread.threadPoolExecutor
            while ((pool.queue.isNotEmpty() || pool.activeCount > 0) && System.nanoTime() < deadline) Thread.sleep(10)
        }

        /** Recipients of mail whose subject holds [part], sorted. */
        private fun mailedTo(part: String): List<String> {
            drain()
            return smtp.messages
                .filter { it.subject.contains(part) }
                .map { (it.getRecipients(Message.RecipientType.TO).single() as InternetAddress).address }
                .sorted()
        }

        private fun allMailedTo(): List<String> {
            drain()
            return smtp.messages.map { (it.getRecipients(Message.RecipientType.TO).single() as InternetAddress).address }.sorted()
        }

        private fun openCount(
            token: String,
            party: String? = null,
            hotelId: String? = null,
            status: Int = 200,
        ) = call(
            get("/api/support/tickets/open-count").apply {
                if (party != null) param("handlingParty", party)
                if (hotelId != null) param("accommodationId", hotelId)
            },
            token,
            status = status,
        ).let { if (status == 200) it["count"].asInt() else -1 }

        @Test fun `a new ticket reaches only the party that handles it, in the Console and by mail`() {
            val viaAgency = open(owner, hotel)["id"].asText()
            val viaAdmin = open(directOwner, direct)["id"].asText()
            assertEquals(listOf("SUPPORT_TICKET_OPENED"), agencyKinds(viaAgency))
            assertTrue(agencyKinds(viaAdmin).isEmpty())
            assertEquals(listOf("SUPPORT_TICKET_OPENED"), adminKinds(admin, viaAdmin))
            assertEquals(listOf("SUPPORT_TICKET_OPENED"), adminKinds(secondAdmin, viaAdmin))
            assertTrue(adminKinds(admin, viaAgency).isEmpty())
            assertEquals(0, jdbc.queryForObject("select count(*) from admin_notifications where admin_id=?", Int::class.java, "off-$run"))
            assertEquals(listOf(agencyMail), mailedTo(hotelName))
            assertEquals(adminMails, mailedTo(directName))
            assertEquals(3, allMailedTo().size)
        }

        @Test fun `a hotel reply and a transfer follow the ticket to its current handler`() {
            val id = open(owner, hotel)["id"].asText()
            forgetMail()
            reply(owner, hotel, id)
            assertEquals(sorted("SUPPORT_TICKET_OPENED", "SUPPORT_TICKET_REPLIED"), agencyKinds(id))
            assertTrue(adminKinds(admin, id).isEmpty())
            assertEquals(listOf(agencyMail), allMailedTo())
            forgetMail()

            transfer(agency, hotel, id, "ADMIN")
            assertEquals(listOf("SUPPORT_TICKET_TRANSFERRED"), adminKinds(admin, id))
            assertEquals(listOf("SUPPORT_TICKET_TRANSFERRED"), adminKinds(secondAdmin, id))
            assertEquals(adminMails, allMailedTo())
            forgetMail()

            reply(owner, hotel, id)
            assertEquals(sorted("SUPPORT_TICKET_TRANSFERRED", "SUPPORT_TICKET_REPLIED"), adminKinds(admin, id))
            assertEquals(2, agencyKinds(id).size)
            assertEquals(adminMails, allMailedTo())
            forgetMail()

            transfer(admin, hotel, id, "AGENCY")
            assertEquals(sorted("SUPPORT_TICKET_OPENED", "SUPPORT_TICKET_REPLIED", "SUPPORT_TICKET_TRANSFERRED"), agencyKinds(id))
            assertEquals(listOf(agencyMail), allMailedTo(), "the Agency that becomes the handler is mailed like Admin was")

            val own = open(directOwner, direct)["id"].asText()
            forgetMail()
            reply(directOwner, direct, own)
            assertEquals(sorted("SUPPORT_TICKET_OPENED", "SUPPORT_TICKET_REPLIED"), adminKinds(admin, own))
            assertEquals(adminMails, allMailedTo())
        }

        @Test fun `the Owner hears the Agency's public reply and status changes but never an internal note`() {
            val id = open(owner, hotel)["id"].asText()
            forgetMail()
            status(agency, hotel, id, "ACCEPTED")
            reply(agency, hotel, id)
            reply(agency, hotel, id, internal = true)
            reply(owner, hotel, id)
            status(agency, hotel, id, "COMPLETED")

            val notices = ownerNotices(owner, hotel, id)
            assertEquals(
                listOf("SUPPORT_TICKET_STATUS_CHANGED", "SUPPORT_TICKET_REPLIED", "SUPPORT_TICKET_STATUS_CHANGED").sorted(),
                notices.map { it["kind"].asText() }.sorted(),
            )
            val replied = notices.single { it["kind"].asText() == "SUPPORT_TICKET_REPLIED" }
            assertEquals("Agency $run", replied["params"]["handlerName"].asText())
            assertEquals("Please send a photo.", replied["params"]["contentPreview"].asText())
            assertEquals(
                setOf("ACCEPTED", "COMPLETED"),
                notices.filter { it["kind"].asText() == "SUPPORT_TICKET_STATUS_CHANGED" }.map { it["params"]["status"].asText() }.toSet(),
            )
            assertEquals(
                setOf("NOT_REQUESTED"),
                jdbc.queryForList("select push_status from owner_notifications where ticket_id=?", String::class.java, id).toSet(),
            )
            assertTrue(ownerNotices(directOwner, direct, id).isEmpty())
            assertEquals(
                3,
                allMailedTo().count { it == "owner-$run@example.test" },
                "Each public event mails the Owner; the internal note does not",
            )
            call(post("/api/notification/accommodations/$hotel/notifications/${replied["id"].asText()}/read"), owner)
            assertEquals(
                2,
                call(get("/api/notification/accommodations/$hotel/notifications").param("unreadOnly", "true"), owner)["items"]
                    .count { it.path("ticketId").asText() == id },
            )
        }

        @Test fun `the Owner of a hotel without an Agency hears Admin without an Agency name`() {
            val id = open(directOwner, direct)["id"].asText()
            reply(admin, direct, id)
            reply(admin, direct, id, internal = true)
            status(admin, direct, id, "ACCEPTED")
            status(admin, direct, id, "COMPLETED")
            val notices = ownerNotices(directOwner, direct, id)
            assertEquals(3, notices.size)
            val replied = notices.single { it["kind"].asText() == "SUPPORT_TICKET_REPLIED" }
            assertTrue(replied["params"].path("handlerName").let { it.isMissingNode || it.isNull })
            assertEquals(
                setOf("ACCEPTED", "COMPLETED"),
                notices.filter { it["kind"].asText() == "SUPPORT_TICKET_STATUS_CHANGED" }.map { it["params"]["status"].asText() }.toSet(),
            )
            assertTrue(ownerNotices(owner, hotel, id).isEmpty())
        }

        @Test fun `the sidebar count follows what each viewer handles or owns`() {
            val first = open(owner, hotel)["id"].asText()
            val second = open(owner, hotel, "USAGE")["id"].asText()
            val admins = open(directOwner, direct)["id"].asText()
            call(
                post("/api/agency/organizations"),
                admin,
                mapOf("name" to "Other $run", "email" to "other-$run@example.test", "password" to password),
                201,
            )
            val other = signIn("AGENCY", "other-$run@example.test")
            // The Admin sees every hotel, so its counts are narrowed to this run's hotels.
            assertEquals(2, openCount(agency, "AGENCY"))
            assertEquals(0, openCount(other, "AGENCY"))
            assertEquals(0, openCount(admin, "ADMIN", hotel))
            assertEquals(1, openCount(admin, "ADMIN", direct))
            assertEquals(2, openCount(admin, hotelId = hotel))
            assertEquals(2, openCount(owner, hotelId = hotel))
            assertEquals(2, openCount(owner))
            assertEquals(0, openCount(owner, hotelId = direct))
            assertEquals(1, openCount(directOwner, hotelId = direct))
            assertEquals(0, openCount(agency, "AGENCY", direct))

            status(agency, hotel, first, "ACCEPTED")
            assertEquals(2, openCount(agency, "AGENCY"))
            status(agency, hotel, first, "COMPLETED")
            assertEquals(1, openCount(agency, "AGENCY"))
            assertEquals(1, openCount(owner, hotelId = hotel))
            transfer(agency, hotel, second, "ADMIN")
            assertEquals(0, openCount(agency, "AGENCY"))
            assertEquals(1, openCount(admin, "ADMIN", hotel))
            status(admin, direct, admins, "ACCEPTED")
            assertEquals(1, openCount(admin, "ADMIN", direct))
            status(admin, direct, admins, "COMPLETED")
            assertEquals(0, openCount(admin, "ADMIN", direct))

            openCount(admin, "NOBODY", status = 400)
        }
    }
