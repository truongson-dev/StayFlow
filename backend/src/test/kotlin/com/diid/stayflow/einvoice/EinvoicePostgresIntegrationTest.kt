package com.diid.stayflow.einvoice

import com.diid.stayflow.authentication.LoginIdentityFixture
import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.authentication.application.port.outbound.VerificationEmail
import com.diid.stayflow.authentication.domain.model.ChallengePurpose
import com.diid.stayflow.billing.application.command.DiscountChargeLine
import com.diid.stayflow.billing.application.command.OpenFolioCommand
import com.diid.stayflow.billing.application.command.PostChargeCommand
import com.diid.stayflow.billing.application.command.ReplaceRoomChargesCommand
import com.diid.stayflow.billing.application.command.RoomChargeLine
import com.diid.stayflow.billing.application.port.inbound.OpenFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.PostChargeUseCase
import com.diid.stayflow.billing.application.port.inbound.ReplaceRoomChargesUseCase
import com.diid.stayflow.booking.BookedRoomFixtures
import com.diid.stayflow.einvoice.application.command.CreateCheckoutDraftCommand
import com.diid.stayflow.einvoice.application.port.inbound.CreateCheckoutDraftUseCase
import com.diid.stayflow.einvoice.application.port.inbound.ProcessCheckoutDraftsUseCase
import com.diid.stayflow.einvoice.application.port.inbound.QueueCheckoutDraftUseCase
import com.diid.stayflow.einvoice.application.port.inbound.ReconcileDueEinvoicesUseCase
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceProviderGateway
import com.diid.stayflow.einvoice.application.port.outbound.MisaConnection
import com.diid.stayflow.einvoice.application.port.outbound.MisaDraftStatus
import com.diid.stayflow.einvoice.application.port.outbound.MisaStatus
import com.diid.stayflow.einvoice.application.port.outbound.MisaTemplate
import com.diid.stayflow.einvoice.application.port.outbound.ProviderGatewayFailure
import com.diid.stayflow.einvoice.application.result.EinvoiceOperationException
import com.diid.stayflow.einvoice.domain.model.Einvoice
import com.diid.stayflow.staff.fixture.startFixtureDuty
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.apache.poi.xssf.usermodel.XSSFWorkbook
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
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
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import java.sql.Timestamp
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.Base64
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

@SpringBootTest
@AutoConfigureMockMvc
@Import(EinvoicePostgresIntegrationTest.TestAdapters::class)
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@Tag("integration")
class EinvoicePostgresIntegrationTest
    @Autowired
    constructor(
        private val mvc: MockMvc,
        private val json: ObjectMapper,
        private val jdbc: JdbcTemplate,
        private val transactions: PlatformTransactionManager,
        private val passwords: PasswordHasher,
        private val clock: TestClock,
        private val mail: TestEmail,
        private val misa: FakeMisa,
        private val openFolio: OpenFolioUseCase,
        private val replaceRooms: ReplaceRoomChargesUseCase,
        private val postCharge: PostChargeUseCase,
        private val checkoutDraft: CreateCheckoutDraftUseCase,
        private val reconcileDue: ReconcileDueEinvoicesUseCase,
        private val queueDraft: QueueCheckoutDraftUseCase,
        private val processDrafts: ProcessCheckoutDraftsUseCase,
    ) {
        companion object {
            private const val ENDPOINT = "https://misa.example.test/apis/itg/meinvoice"

            @JvmStatic @DynamicPropertySource
            fun properties(registry: DynamicPropertyRegistry) {
                registry.add("guest.data-protection.key-id") { "test-1" }
                registry.add("guest.data-protection.key") {
                    com.diid.stayflow.guest.GuestFixtures
                        .key(4)
                }
                registry.add("guest.identity-hash-key") {
                    com.diid.stayflow.guest.GuestFixtures
                        .key(5)
                }
                registry.add("spring.datasource.url") { System.getenv("AUTH_TEST_DATABASE_URL") }
                registry.add("spring.datasource.username") { System.getenv("AUTH_TEST_DATABASE_USERNAME") }
                registry.add("spring.datasource.password") { System.getenv("AUTH_TEST_DATABASE_PASSWORD") }
                registry.add("authentication.access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 1 }) }
                registry.add("authentication.guest-access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 2 }) }
                registry.add("reservation.guest-access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 2 }) }
                registry.add("reservation.guest-app-url") { "https://guest.example.test/" }
                registry.add("authentication.secret-pepper") { Base64.getEncoder().encodeToString(ByteArray(32) { 3 }) }
                registry.add("einvoice.data-protection.key-id") { "test-1" }
                registry.add("einvoice.data-protection.key") { Base64.getEncoder().encodeToString(ByteArray(32) { 9 }) }
                registry.add("einvoice.misa.allowed-endpoints") { ENDPOINT }
            }

            // 2026-09-25 10:00 in Asia/Ho_Chi_Minh, the accommodations' default business time zone.
            private val START = Instant.parse("2026-09-25T03:00:00Z")
            private val INVOICE_PERMISSIONS =
                listOf(
                    "einvoice.invoice.read",
                    "einvoice.invoice.create",
                    "einvoice.invoice.update",
                    "einvoice.invoice.issue",
                    "einvoice.invoice.cancel",
                )
        }

        class TestClock : Clock() {
            @Volatile var now: Instant = START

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

        /** Stands in for MISA: no request of this test leaves the JVM. */
        class FakeMisa : EinvoiceProviderGateway {
            val connections = CopyOnWriteArrayList<MisaConnection>()
            val submitted = CopyOnWriteArrayList<String>()

            @Volatile var templates = listOf(MisaTemplate("1C26TYY", "1", "Hoa don GTGT"))

            @Volatile var submitFailure: ProviderGatewayFailure? = null

            @Volatile var draft = MisaDraftStatus("ref", 0, null, null, null, null, null)

            @Volatile var status = MisaStatus("tx-1", 0, null, null, null)

            @Volatile var statusFailure: ProviderGatewayFailure? = null

            @Volatile var draftFailure: ProviderGatewayFailure? = null

            fun reset() {
                connections.clear()
                submitted.clear()
                templates = listOf(MisaTemplate("1C26TYY", "1", "Hoa don GTGT"))
                submitFailure = null
                draft = MisaDraftStatus("ref", 0, null, null, null, null, null)
                status = MisaStatus("tx-1", 0, null, null, null)
                statusFailure = null
                draftFailure = null
            }

            override fun templates(
                connection: MisaConnection,
                year: Int,
            ): List<MisaTemplate> {
                connections += connection
                return templates
            }

            override fun preview(
                connection: MisaConnection,
                invoice: Einvoice,
                invoiceDate: LocalDate,
            ): String {
                connections += connection
                return "https://view.example.test/${invoice.providerState.refId}"
            }

            override fun submitDraft(
                connection: MisaConnection,
                invoice: Einvoice,
                invoiceDate: LocalDate,
            ) {
                connections += connection
                submitted += invoice.providerState.refId
                submitFailure?.let { throw it }
            }

            override fun draftStatus(
                connection: MisaConnection,
                refId: String,
            ): MisaDraftStatus {
                draftFailure?.let { throw it }
                return draft.copy(refId = refId)
            }

            override fun status(
                connection: MisaConnection,
                transactionId: String,
            ): MisaStatus {
                statusFailure?.let { throw it }
                return status.copy(transactionId = transactionId)
            }

            override fun publishView(
                connection: MisaConnection,
                transactionId: String,
            ) = "https://lookup.example.test/$transactionId"
        }

        @TestConfiguration(proxyBeanMethods = false)
        class TestAdapters {
            @Bean @Primary
            fun einvoiceTestClock() = TestClock()

            @Bean @Primary
            fun einvoiceTestEmail() = TestEmail()

            @Bean @Primary
            fun einvoiceTestGateway() = FakeMisa()
        }

        private lateinit var owner: String
        private lateinit var otherOwner: String
        private lateinit var accountant: String
        private lateinit var receptionist: String
        private val base = "/api/einvoice/accommodations/hotel-a/invoices"
        private val provider = "/api/einvoice/accommodations/hotel-a/provider"

        @BeforeEach fun seed() {
            clock.now = START
            mail.codes.clear()
            misa.reset()
            jdbc.execute("TRUNCATE accommodation_owner, auth_login_identities, auth_refresh_sessions, auth_challenges CASCADE")
            val hash = passwords.passwordHash("correct-password-123")
            for (id in listOf("owner-a", "owner-b")) {
                jdbc.update(
                    "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at,updated_at) " +
                        "values (?,?,?,?,true,now(),now())",
                    id,
                    "$id@example.test",
                    LoginIdentityFixture.forEmail(jdbc, "$id@example.test", hash),
                    id,
                )
            }
            for ((id, ownerId, profile) in listOf(
                Triple("hotel-a", "owner-a", "StayFlow"),
                Triple("hotel-b", "owner-b", "StayFlow"),
                Triple("hotel-ext", "owner-a", "EXTERNAL"),
            )) {
                jdbc.update(
                    "insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) " +
                        "values (?,?,?,?,'test','active',?,now(),now())",
                    id,
                    ownerId,
                    id,
                    id,
                    profile,
                )
                com.diid.stayflow.guest.GuestFixtures.insert(
                    jdbc,
                    "guest-$id",
                    id,
                    "G-$id",
                    "Guest $id",
                )
            }
            for ((id, scope) in listOf(
                "bk-1" to "hotel-a",
                "bk-2" to "hotel-a",
                "bk-3" to "hotel-a",
                "bk-nofolio" to "hotel-a",
                "bk-b" to "hotel-b",
                "bk-ext" to "hotel-ext",
            )) {
                booking(id, scope)
            }
            // Hotel A charges VAT: its stays are posted at 8% and keep that rate whatever tax.vat says later.
            vat(true, 8)
            for (scope in listOf("hotel-a", "hotel-b")) BookedRoomFixtures.catalog(jdbc, scope)
            for ((id, scope) in listOf("bk-1" to "hotel-a", "bk-2" to "hotel-a", "bk-3" to "hotel-a", "bk-b" to "hotel-b")) {
                for (room in listOf("$id-r1", "$id-r2")) {
                    BookedRoomFixtures.room(
                        jdbc,
                        scope,
                        id,
                        room,
                        "IN_HOUSE",
                        START.minus(Duration.ofHours(1)),
                        START.plus(Duration.ofDays(2)),
                    )
                }
                openFolio.execute(OpenFolioCommand(scope, id))
                replaceRooms.execute(
                    ReplaceRoomChargesCommand(
                        scope,
                        id,
                        listOf(RoomChargeLine("$id-r1", "Room 101", 500_000), RoomChargeLine("$id-r2", "Room 102", 300_000)),
                        DiscountChargeLine("Voucher", 100_000),
                    ),
                )
            }
            staff("accountant", INVOICE_PERMISSIONS)
            staff("receptionist", listOf("einvoice.invoice.read"))
            com.diid.stayflow.subscription.SubscribedPropertyFixture
                .assignExisting(jdbc)
            owner = login("OWNER", "owner-a@example.test", null)
            otherOwner = login("OWNER", "owner-b@example.test", null)
            accountant = login("STAFF", "accountant@example.test", "hotel-a")
            receptionist = login("STAFF", "receptionist@example.test", "hotel-a")
        }

        @Test fun `e-invoices require authentication permission and the caller's accommodation`() {
            call(get(base), null, expected = 401)
            val invoice = call(post(base), accountant, mapOf("bookingId" to "bk-1"), 201)
            assertEquals("EINVOICE_FORBIDDEN", call(post(base), receptionist, mapOf("bookingId" to "bk-2"), 403)["code"].asText())
            call(post("$base/${invoice["id"].asText()}/cancel"), receptionist, mapOf("reason" to "x"), 403)
            call(get("$base/${invoice["id"].asText()}/export"), receptionist, expected = 403)
            call(get(provider), accountant, expected = 403)
            assertEquals(1, call(get(base), receptionist)["items"].size())
            // A foreign accommodation is reported as missing, never as someone else's.
            assertEquals("EINVOICE_NOT_FOUND", call(get(base), otherOwner, expected = 404)["code"].asText())
            call(get("/api/einvoice/accommodations/hotel-b/invoices"), accountant, expected = 404)
            call(get("/api/einvoice/accommodations/hotel-b/invoices/${invoice["id"].asText()}"), otherOwner, expected = 404)
            // A booking of another accommodation does not resolve under this one.
            call(post(base), owner, mapOf("bookingId" to "bk-b"), 404)
            call(post("/api/einvoice/accommodations/hotel-b/invoices"), otherOwner, mapOf("bookingId" to "bk-b"), 201)
            assertEquals(1, call(get(base), owner)["items"].size())
        }

        @Test fun `writes need StayFlow as the accommodation's PMS`() {
            val ext = "/api/einvoice/accommodations/hotel-ext/invoices"
            call(get(ext), owner)
            val failure = call(post(ext), owner, mapOf("buyerName" to "A", "baseAmount" to 100_000), 409)
            assertEquals("EINVOICE_PMS_MODE_EXTERNAL", failure["code"].asText())
            call(post("/api/einvoice/accommodations/hotel-ext/provider/challenge"), owner, providerBody(), 409)
            val system =
                assertThrows(
                    EinvoiceOperationException::class.java,
                ) { checkoutDraft.execute(CreateCheckoutDraftCommand("hotel-ext", "bk-ext")) }
            assertEquals("EINVOICE_PMS_MODE_EXTERNAL", system.code)
            assertEquals(0, count("select count(*) from einvoices"))
        }

        @Test fun `a booking draft takes the folio lines with VAT per line and the booker as buyer`() {
            vat(true, 8)
            val invoice = call(post(base), accountant, mapOf("bookingId" to "bk-1", "buyerEmail" to "guest@example.test"), 201)
            assertEquals("EIV26-0001", invoice["code"].asText())
            assertEquals("DRAFT", invoice["status"].asText())
            assertEquals("MANUAL_DRAFT", invoice["issueMode"].asText())
            assertEquals("BK-1", invoice["bookingCode"].asText())
            assertEquals("Guest hotel-a", invoice["buyerName"].asText())
            assertEquals("1C26TYY", invoice["serial"].asText())
            assertEquals(listOf(-62_500L, -37_500L, 300_000L, 500_000L), invoice["lines"].map { it["amount"].asLong() }.sorted())
            assertEquals(listOf(-5_000L, -3_000L, 24_000L, 40_000L), invoice["lines"].map { it["vatAmount"].asLong() }.sorted())
            assertEquals(listOf("ROOM", "ROOM", "DISCOUNT", "DISCOUNT"), invoice["lines"].map { it["refType"].asText() })
            assertEquals(700_000, invoice["baseAmount"].asLong())
            assertEquals(56_000, invoice["vatAmount"].asLong())
            assertEquals(756_000, invoice["total"].asLong())
            assertEquals("accountant", invoice["createdBy"]["id"].asText())

            val duplicate = call(post(base), owner, mapOf("bookingId" to "bk-1"), 409)
            assertEquals(invoice["id"].asText(), duplicate["params"]["einvoiceId"].asText())
            val manual =
                call(
                    post(base),
                    owner,
                    mapOf(
                        "buyerName" to "Cong ty A",
                        "buyerTaxCode" to "0101234567",
                        "vatPercent" to 10,
                        "lines" to listOf(mapOf("description" to "Hoi nghi", "quantity" to 2, "unitPrice" to 1_000_000)),
                    ),
                    201,
                )
            assertEquals("EIV26-0002", manual["code"].asText())
            assertEquals(2_200_000, manual["total"].asLong())
            assertEquals("Lần", manual["lines"][0]["unit"].asText())

            call(post(base), owner, mapOf("buyerName" to "A"), 400).let { assertEquals("EINVOICE_INVALID_AMOUNT", it["code"].asText()) }
            call(post(base), owner, mapOf("baseAmount" to 1_000), 400).let { assertEquals("buyerName", it["params"]["field"].asText()) }
            call(post(base), owner, mapOf("buyerName" to "A", "buyerTaxCode" to "12345", "baseAmount" to 1_000), 400).let {
                assertEquals("EINVOICE_INVALID_TAX_CODE", it["code"].asText())
                assertEquals("buyerTaxCode", it["params"]["field"].asText())
            }
            call(post(base), owner, mapOf("buyerName" to "A", "baseAmount" to 1_000, "extra" to 1), 400).let {
                assertEquals("extra", it["params"]["field"].asText())
            }
            call(
                post(base),
                owner,
                mapOf(
                    "buyerName" to "A",
                    "lines" to listOf(mapOf("description" to "x", "unitPrice" to 1, "quantity" to 0)),
                ),
                400,
            ).let { assertEquals("lines[0].quantity", it["params"]["field"].asText()) }

            val summary = call(get("$base/summary"), receptionist)
            assertEquals(2, summary["total"].asLong())
            assertEquals(2, summary["byStatus"]["DRAFT"].asLong())
            assertTrue(summary["vatEnabled"].asBoolean())
            assertEquals(8, summary["vatPercent"].asInt())
            val page = call(get("$base?status=DRAFT&size=1"), receptionist)
            assertEquals(1, page["items"].size())
            assertTrue(page["hasNext"].asBoolean())
            call(get("$base?status=draft"), receptionist, expected = 400)
        }

        @Test fun `a hand-made draft carries no VAT while tax vat is disabled, a booking draft the VAT its folio charged`() {
            vat(false, 8)
            val summary = call(get("$base/summary"), accountant)
            assertFalse(summary["vatEnabled"].asBoolean())
            assertEquals(8, summary["vatPercent"].asInt())

            val manual = call(post(base), accountant, mapOf("buyerName" to "A", "baseAmount" to 1_000_000), 201)
            assertEquals(0, manual["vatPercent"].asInt())
            assertEquals(0, manual["vatAmount"].asLong())
            assertEquals(1_000_000, manual["total"].asLong())
            val booking = call(post(base), accountant, mapOf("bookingId" to "bk-1", "vatPercent" to 0), 201)
            assertEquals(listOf(-5_000L, -3_000L, 24_000L, 40_000L), booking["lines"].map { it["vatAmount"].asLong() }.sorted())
            assertEquals(756_000, booking["total"].asLong())

            call(post(base), accountant, mapOf("buyerName" to "A", "baseAmount" to 1_000_000, "vatPercent" to 8), 400).let {
                assertEquals("EINVOICE_INVALID_INPUT", it["code"].asText())
                assertEquals("vatPercent", it["params"]["field"].asText())
            }
            assertEquals(2, count("select count(*) from einvoices"))
        }

        @Test fun `manual invoice numbers cannot repeat after cancellation or with padding differences`() {
            fun draft() = call(post(base), accountant, mapOf("buyerName" to "Audit", "baseAmount" to 50_000), 201)["id"].asText()
            val first = draft()
            val second = draft()
            call(post("$base/$first/manual-issued"), accountant, mapOf("serial" to "1C26TYY", "invoiceNo" to "0000012"))
            val duplicate =
                call(post("$base/$second/manual-issued"), accountant, mapOf("serial" to " 1c26tyy ", "invoiceNo" to "12"), 409)
            assertEquals("EINVOICE_DUPLICATE_NUMBER", duplicate["code"].asText())
            assertEquals("invoiceNo", duplicate["params"]["field"].asText())
            assertEquals("DRAFT", call(get("$base/$second"), accountant)["status"].asText())
            call(post("$base/$first/cancel"), accountant, mapOf("reason" to "Cancelled in provider portal"))
            assertEquals(
                "EINVOICE_DUPLICATE_NUMBER",
                call(
                    post("$base/$second/manual-issued"),
                    accountant,
                    mapOf("serial" to "1C26TYY", "invoiceNo" to "0000012"),
                    409,
                )["code"].asText(),
            )
            // A different series has its own numbering sequence.
            call(post("$base/$second/manual-issued"), accountant, mapOf("serial" to "1C26TZZ", "invoiceNo" to "12"))
            assertEquals(1, count("select count(*) from einvoices where status='CANCELLED'"))
            assertEquals(1, count("select count(*) from einvoices where status='ISSUED'"))
        }

        @Test fun `seller and template snapshots define independent invoice numbering scopes`() {
            val ids =
                (1..3).map {
                    call(post(base), accountant, mapOf("buyerName" to "Audit", "baseAmount" to 50_000), 201)["id"].asText()
                }
            // Imported legacy null templates stay distinct from known templates; never guess equivalence.
            jdbc.update("update einvoices set seller_tax_code='0101234567', template=null where id=?", ids[0])
            jdbc.update("update einvoices set seller_tax_code='0101234567', template='1' where id=?", ids[1])
            jdbc.update("update einvoices set seller_tax_code='0107654321', template='1' where id=?", ids[2])
            ids.forEach { id ->
                call(post("$base/$id/manual-issued"), accountant, mapOf("serial" to "1C26TYY", "invoiceNo" to "42"))
            }
            assertEquals(3, count("select count(*) from einvoices where status='ISSUED'"))
        }

        @Test fun `concurrent manual issues with the same identity have exactly one winner`() {
            val ids =
                (1..2).map {
                    call(post(base), accountant, mapOf("buyerName" to "Audit", "baseAmount" to 50_000), 201)["id"].asText()
                }
            val start = CountDownLatch(1)
            val workers = Executors.newFixedThreadPool(2)
            try {
                val results =
                    ids.map { id ->
                        workers.submit<MockHttpServletResponse> {
                            check(start.await(10, TimeUnit.SECONDS))
                            raw(
                                post("$base/$id/manual-issued")
                                    .contentType(MediaType.APPLICATION_JSON)
                                    .content(json.writeValueAsBytes(mapOf("serial" to "1C26TYY", "invoiceNo" to "42"))),
                                accountant,
                            )
                        }
                    }
                start.countDown()
                val responses = results.map { it.get(30, TimeUnit.SECONDS) }
                assertEquals(listOf(200, 409), responses.map { it.status }.sorted())
                assertEquals(
                    "EINVOICE_DUPLICATE_NUMBER",
                    json.readTree(responses.single { it.status == 409 }.contentAsByteArray)["code"].asText(),
                )
            } finally {
                workers.shutdownNow()
                assertTrue(workers.awaitTermination(10, TimeUnit.SECONDS))
            }
            assertEquals(1, count("select count(*) from einvoices where status='ISSUED'"))
            assertEquals(1, count("select count(*) from einvoices where status='DRAFT' and invoice_no is null"))
        }

        @Test fun `the manual flow edits exports records the issue and cancels`() {
            val id = call(post(base), accountant, mapOf("bookingId" to "bk-1"), 201)["id"].asText()
            val edited =
                call(
                    patch("$base/$id"),
                    accountant,
                    mapOf(
                        "buyerTaxCode" to "0101234567",
                        "note" to null,
                        "buyerEmail" to "b@example.test",
                    ),
                )
            assertEquals("0101234567", edited["buyerTaxCode"].asText())
            assertEquals(1, edited["version"].asLong())
            call(patch("$base/$id"), accountant, mapOf("baseAmount" to 1), 400)
            call(patch("$base/$id"), accountant, mapOf("buyerTaxCode" to "0101234567-1"), 400).let {
                assertEquals("EINVOICE_INVALID_TAX_CODE", it["code"].asText())
            }
            call(patch("$base/$id"), accountant, mapOf("buyerEmail" to "b@"), 400).let {
                assertEquals("EINVOICE_INVALID_INPUT", it["code"].asText())
                assertEquals("buyerEmail", it["params"]["field"].asText())
            }

            val export = raw(get("$base/$id/export"), accountant)
            assertEquals(200, export.status)
            assertEquals("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", export.contentType)
            assertTrue(export.getHeader("Content-Disposition")!!.contains("einvoice-EIV26-0001.xlsx"))
            XSSFWorkbook(export.contentAsByteArray.inputStream()).use { workbook ->
                val sheet = workbook.getSheet("HDDT")
                assertEquals(19, sheet.getRow(0).lastCellNum.toInt())
                assertEquals("EIV26-0001", sheet.getRow(1).getCell(0).stringCellValue)
                assertEquals("BK-1", sheet.getRow(1).getCell(3).stringCellValue)
                assertEquals(700_000.0, sheet.getRow(5).getCell(14).numericCellValue)
            }
            val exported = call(get("$base/$id"), receptionist)
            assertEquals("EXPORTED", exported["status"].asText())
            assertEquals(START, Instant.parse(exported["exportedAt"].asText()))
            assertEquals("EINVOICE_INVALID_TRANSITION", call(delete("$base/$id"), accountant, expected = 409)["code"].asText())

            call(
                post("$base/$id/manual-issued"),
                accountant,
                mapOf(
                    "serial" to "1C26TYY",
                    "invoiceNo" to "12",
                    "issuedAt" to "2099-01-01T00:00:00Z",
                ),
                400,
            )
            val issued =
                call(
                    post("$base/$id/manual-issued"),
                    accountant,
                    mapOf("serial" to "1C26TYY", "invoiceNo" to "0000012", "lookupUrl" to "https://portal.example.test/x"),
                )
            assertEquals("ISSUED", issued["status"].asText())
            assertEquals("MANUAL_OPERATOR", issued["statusSource"].asText())
            call(patch("$base/$id"), accountant, mapOf("note" to "late"), 409)
            call(post("$base/$id/cancel"), accountant, mapOf("reason" to " "), 400)
            val cancelled = call(post("$base/$id/cancel"), accountant, mapOf("reason" to "Voided in the portal"))
            assertEquals("CANCELLED", cancelled["status"].asText())
            call(get("$base/$id/export"), accountant, expected = 409)
            // Only a live invoice blocks a new one for the booking.
            call(post(base), accountant, mapOf("bookingId" to "bk-1"), 201)

            val draft = call(post(base), accountant, mapOf("buyerName" to "A", "baseAmount" to 50_000), 201)["id"].asText()
            call(delete("$base/$draft"), accountant, expected = 204)
            call(get("$base/$draft"), accountant, expected = 404)
        }

        @Test fun `queued checkout keeps its VAT decision across policy changes and duplicate enqueue`() {
            queueDraft.execute(CreateCheckoutDraftCommand("hotel-a", "bk-1"))
            vat(false, 10)
            queueDraft.execute(CreateCheckoutDraftCommand("hotel-a", "bk-1"))
            assertEquals(8, jdbc.queryForObject("select vat_percent from checkout_invoice_jobs", Int::class.java))
            // The immediate after-commit attempt must use the same snapshot as the delayed worker.
            val immediate = checkoutDraft.execute(CreateCheckoutDraftCommand("hotel-a", "bk-1")).single()
            assertEquals(8, immediate.vatPercent)
            assertEquals(756_000L, immediate.total)
            assertEquals(1, processDrafts.execute())
            assertEquals(1, count("select count(*) from einvoices"))
            assertEquals(0, count("select count(*) from checkout_invoice_jobs"))
        }

        @Test fun `delayed draft retains zero rate and disabled checkout does not gain a new invoice`() {
            vat(true, 0)
            queueDraft.execute(CreateCheckoutDraftCommand("hotel-a", "bk-1"))
            vat(false, 8)
            queueDraft.execute(CreateCheckoutDraftCommand("hotel-a", "bk-2"))
            vat(true, 10)
            assertEquals(2, processDrafts.execute())
            assertEquals(1, count("select count(*) from einvoices"))
            assertEquals(0, jdbc.queryForObject("select vat_percent from einvoices where booking_id='bk-1'", Int::class.java))
            // Original folio tax wins over the header default: its charges were posted at 8%.
            assertEquals(756_000L, jdbc.queryForObject("select total from einvoices where booking_id='bk-1'", Long::class.java))
            assertEquals(0, count("select count(*) from checkout_invoice_jobs"))
        }

        @Test fun `disabled checkout still updates an existing draft from the final folio`() {
            val existing = checkoutDraft.execute(CreateCheckoutDraftCommand("hotel-a", "bk-1")).single()
            charge("bk-1", "SURCHARGE", "Late checkout", 100_000)
            vat(false, 8)
            queueDraft.execute(CreateCheckoutDraftCommand("hotel-a", "bk-1"))
            assertEquals(1, processDrafts.execute())
            assertEquals(1, count("select count(*) from einvoices"))
            assertEquals(
                existing.total + 108_000L,
                jdbc.queryForObject("select total from einvoices where id=?", Long::class.java, existing.id),
            )
        }

        @Test fun `parallel checkout workers consume each intent once without duplicate invoices`() {
            for (id in listOf("bk-1", "bk-2", "bk-3")) {
                queueDraft.execute(CreateCheckoutDraftCommand("hotel-a", id))
            }
            vat(false, 10)
            val start = CountDownLatch(1)
            val workers = Executors.newFixedThreadPool(2)
            try {
                val results =
                    (1..2).map {
                        workers.submit<Int> {
                            check(start.await(10, TimeUnit.SECONDS))
                            processDrafts.execute()
                        }
                    }
                start.countDown()
                assertEquals(3, results.sumOf { it.get(30, TimeUnit.SECONDS) })
            } finally {
                workers.shutdownNow()
                assertTrue(workers.awaitTermination(10, TimeUnit.SECONDS))
            }
            assertEquals(3, count("select count(*) from einvoices"))
            assertEquals(3, count("select count(distinct booking_id) from einvoices"))
            assertEquals(0, count("select count(*) from checkout_invoice_jobs"))
            assertEquals(3, count("select count(*) from einvoices where vat_percent=8 and total=756000"))
        }

        @Test fun `a plan without e-invoicing gets no checkout draft and its queued intent is done`() {
            vat(true, 8)
            // E-invoicing is a Finance & invoicing feature, never part of the foundation.
            jdbc.update("delete from subscription_plan_entitlements where permission_code='einvoice.invoice.create'")

            assertTrue(checkoutDraft.execute(CreateCheckoutDraftCommand("hotel-a", "bk-1")).isEmpty())
            queueDraft.execute(CreateCheckoutDraftCommand("hotel-a", "bk-2"))
            assertEquals(1, processDrafts.execute())

            assertEquals(0, count("select count(*) from einvoices"))
            assertEquals(0, count("select count(*) from checkout_invoice_jobs"))
        }

        @Test fun `the checkout port drafts once per booking in its own transaction`() {
            vat(false, 8)
            assertTrue(checkoutDraft.execute(CreateCheckoutDraftCommand("hotel-a", "bk-1")).isEmpty())
            assertEquals(0, count("select count(*) from einvoices"))
            vat(true, 8)
            val first = checkoutDraft.execute(CreateCheckoutDraftCommand("hotel-a", "bk-1")).single()
            assertEquals("DRAFT", first.status)
            assertEquals("Guest hotel-a", first.buyerName)
            assertNull(first.createdBy)
            assertEquals(first.id, checkoutDraft.execute(CreateCheckoutDraftCommand("hotel-a", "bk-1")).single().id)
            assertTrue(checkoutDraft.execute(CreateCheckoutDraftCommand("hotel-a", "bk-nofolio")).isEmpty())
            assertEquals(1, count("select count(*) from einvoices"))

            // A failing draft never rolls back the checkout that called it.
            TransactionTemplate(transactions).executeWithoutResult {
                jdbc.update("update bookings set status='CHECKED_OUT', checked_out_at=now() where id='bk-3'")
                assertThrows(
                    EinvoiceOperationException::class.java,
                ) { checkoutDraft.execute(CreateCheckoutDraftCommand("hotel-a", "bk-missing")) }
                assertEquals(1, checkoutDraft.execute(CreateCheckoutDraftCommand("hotel-a", "bk-2")).size)
            }
            assertEquals("CHECKED_OUT", jdbc.queryForObject("select status from bookings where id='bk-3'", String::class.java))
            assertEquals(2, count("select count(*) from einvoices"))
            // A booking of another accommodation is not found under this one.
            val foreign =
                assertThrows(
                    EinvoiceOperationException::class.java,
                ) { checkoutDraft.execute(CreateCheckoutDraftCommand("hotel-a", "bk-b")) }
            assertEquals("EINVOICE_NOT_FOUND", foreign.code)
        }

        @Test fun `a stay transferred to a debtor's receivable is invoiced to that debtor`() {
            vat(true, 8)
            // CO-07: the balance of bk-1 goes to the company's city ledger; the booker is only the guest who stayed.
            val debtId = transfer("bk-1", "Công ty ABC")
            // An owner corrects the debtor in finance: the draft takes the name finance holds now.
            jdbc.update("update debts set party_name = 'Công ty TNHH ABC' where id = ?", debtId)
            val draft = checkoutDraft.execute(CreateCheckoutDraftCommand("hotel-a", "bk-1", "Nguyen Van Booker")).single()
            assertEquals("Công ty TNHH ABC", draft.buyerName)
            assertNull(draft.buyerTaxCode)
            // The existing invoice keeps its buyer, as reception may have completed it by then.
            jdbc.update("update debts set party_name = 'Công ty XYZ' where id = ?", debtId)
            assertEquals("Công ty TNHH ABC", checkoutDraft.execute(CreateCheckoutDraftCommand("hotel-a", "bk-1")).single().buyerName)

            // A receivable credited back to nothing (VOID) names no debtor: the booker stays the buyer.
            jdbc.update("update debts set status = 'VOID' where id = ?", transfer("bk-2", "Công ty DEF"))
            assertEquals(
                "Nguyen Van Booker",
                checkoutDraft.execute(CreateCheckoutDraftCommand("hotel-a", "bk-2", "Nguyen Van Booker")).single().buyerName,
            )

            // A draft made by hand from the booking defaults to the debtor too; a buyer typed by hand wins.
            transfer("bk-3", "Công ty GHI")
            assertEquals("Công ty GHI", call(post(base), accountant, mapOf("bookingId" to "bk-3"), 201)["buyerName"].asText())
        }

        @Test fun `the MISA connection is saved after a one-time code and its secret is sealed`() {
            assertEquals(204, raw(get(provider), owner).status)
            call(
                post("$provider/challenge"),
                owner,
                providerBody() - "clientId",
                400,
            ).let { assertEquals("clientId", it["params"]["field"].asText()) }
            call(post("$provider/challenge"), owner, providerBody(endpoint = "https://evil.example.test"), 400).let {
                assertEquals("endpoint", it["params"]["field"].asText())
            }
            call(post("$provider/challenge"), owner, providerBody() + ("code" to "1"), 400)

            val proof = challenge(owner, providerBody())
            call(put(provider), owner, providerBody() + proof + ("code" to "000000"), 401).let {
                assertEquals("ACTION_VERIFICATION_FAILED", it["code"].asText())
            }
            // The code is bound to the body it was requested for.
            call(put(provider), owner, providerBody(username = "other") + proof, 401)
            val saved = saveProvider()
            assertTrue(saved["hasSecret"].asBoolean())
            assertEquals(ENDPOINT, saved["endpoint"].asText())
            assertFalse(saved.toString().contains("s3cret") || saved.toString().contains("client-1"))
            val secretRef =
                jdbc.queryForObject(
                    "select secret_ref from integration_configs where accommodation_id='hotel-a'",
                    String::class.java,
                )!!
            assertTrue(secretRef.startsWith("v1:test-1:"))
            assertFalse(secretRef.contains("s3cret"))
            assertEquals(
                "MISA|0100000000|misa-user",
                jdbc.queryForObject(
                    "select provider||'|'||(settings->>'taxCode')||'|'||(settings->>'username') from integration_configs where accommodation_id='hotel-a'",
                    String::class.java,
                ),
            )

            // Omitted credentials keep the stored secret.
            val kept = body(enabled = false) - listOf("clientId", "clientSecret", "password")
            val updated = call(put(provider), owner, kept + challenge(owner, kept))
            assertFalse(updated["enabled"].asBoolean())
            assertEquals(
                secretRef,
                jdbc.queryForObject("select secret_ref from integration_configs where accommodation_id='hotel-a'", String::class.java),
            )

            // A change between the code and its use makes the code stale.
            val stale = challenge(owner, providerBody())
            jdbc.update("update integration_configs set updated_at = updated_at + interval '1 second'")
            call(put(provider), owner, providerBody() + stale, 401)

            val mailCount = mail.codes.size
            val connected = call(post("$provider/connection-test"), owner)
            assertEquals(mailCount, mail.codes.size)
            assertTrue(connected["connected"].asBoolean())
            assertEquals("1C26TYY", connected["templates"][0]["serial"].asText())
            assertEquals(
                "s3cret",
                misa.connections
                    .last()
                    .secret.clientSecret,
            )
            assertEquals(
                "pass-1",
                misa.connections
                    .last()
                    .secret.password,
            )
            assertEquals(1, count("select count(*) from einvoice_provider_attempts where action='CONNECTION_TEST' and status='SUCCEEDED'"))
            assertEquals(
                0,
                count(
                    "select count(*) from einvoice_provider_attempts where request::text like '%s3cret%' or request::text like '%pass-1%'",
                ),
            )
        }

        @Test fun `a booking invoice follows its folio until it is issued`() {
            vat(true, 8)
            val id = call(post(base), accountant, mapOf("bookingId" to "bk-1"), 201)["id"].asText()
            call(patch("$base/$id"), accountant, mapOf("buyerTaxCode" to "0101234567", "note" to "Cong tac"))
            // Minibar and a late surcharge reach the folio after the draft was made.
            charge("bk-1", "SERVICE", "Minibar", 150_000)
            charge("bk-1", "SURCHARGE", "Late checkout", 200_000)

            val draft = checkoutDraft.execute(CreateCheckoutDraftCommand("hotel-a", "bk-1")).single()
            assertEquals(id, draft.id)
            assertEquals("EIV26-0001", draft.code)
            assertEquals("DRAFT", draft.status)
            assertEquals(1_050_000, draft.baseAmount)
            assertEquals(84_000, draft.vatAmount)
            assertEquals(1_134_000, draft.total)
            val stored = call(get("$base/$id"), receptionist)
            assertEquals(
                listOf("Room 101", "Room 102", "Voucher", "Voucher", "Late checkout", "Minibar"),
                stored["lines"].map { it["description"].asText() },
            )
            assertEquals(listOf(1, 2, 3, 4, 5, 6), stored["lines"].map { it["lineNo"].asInt() })
            assertEquals(
                listOf(-5_000L, -3_000L, 12_000L, 16_000L, 24_000L, 40_000L),
                stored["lines"].map { it["vatAmount"].asLong() }.sorted(),
            )
            assertEquals("0101234567", stored["buyerTaxCode"].asText())
            assertEquals("Cong tac", stored["note"].asText())
            assertEquals(1, count("select count(*) from einvoices"))
            // Nothing changed: a repeated checkout keeps the invoice as it is.
            val version = stored["version"].asLong()
            checkoutDraft.execute(CreateCheckoutDraftCommand("hotel-a", "bk-1"))
            assertEquals(version, call(get("$base/$id"), receptionist)["version"].asLong())

            // Issuing what the folio no longer holds is refused; an export rebuilds the invoice first.
            charge("bk-1", "SERVICE", "Laundry", 50_000)
            val issue = mapOf("serial" to "1C26TYY", "invoiceNo" to "0000012")
            call(post("$base/$id/manual-issued"), accountant, issue, 409).let {
                assertEquals("EINVOICE_FOLIO_CHANGED", it["code"].asText())
                assertEquals(1_134_000, it["params"]["total"].asLong())
                assertEquals(1_188_000, it["params"]["folioTotal"].asLong())
            }
            assertEquals("DRAFT", call(get("$base/$id"), receptionist)["status"].asText())
            XSSFWorkbook(raw(get("$base/$id/export"), accountant).contentAsByteArray.inputStream()).use { workbook ->
                val sheet = workbook.getSheet("HDDT")
                assertTrue((1..7).any { sheet.getRow(it).getCell(10).stringCellValue == "Laundry" })
                assertEquals(1_100_000.0, sheet.getRow(8).getCell(14).numericCellValue)
            }
            val exported = call(get("$base/$id"), receptionist)
            assertEquals("EXPORTED", exported["status"].asText())
            assertEquals(1_188_000, exported["total"].asLong())
            assertEquals(7, exported["lines"].size())
            val issued = call(post("$base/$id/manual-issued"), accountant, issue)
            assertEquals("ISSUED", issued["status"].asText())
            assertEquals(1_188_000, issued["total"].asLong())

            // An issued invoice is never rewritten; a later charge needs an adjustment in the tax portal.
            charge("bk-1", "SERVICE", "Late minibar", 30_000)
            assertEquals(1_188_000, checkoutDraft.execute(CreateCheckoutDraftCommand("hotel-a", "bk-1")).single().total)
            raw(get("$base/$id/export"), accountant)
            assertEquals(7, call(get("$base/$id"), receptionist)["lines"].size())
        }

        @Test fun `room charges read as nights at the nightly rate, one line per rate, and keep the folio VAT`() {
            vat(true, 8)
            roomCatalog()
            stay("bk-3-r1", "DAY", 250_000, 250_000)
            stay("bk-3-r2", "DAY", 100_000, 200_000)
            val invoice = call(post(base), accountant, mapOf("bookingId" to "bk-3"), 201)
            val lines = invoice["lines"]
            assertEquals(
                listOf("Deluxe · 101 · 03/10–05/10", "Deluxe · 101 · 03/10–04/10", "Deluxe · 101 · 04/10–05/10", "Voucher", "Voucher"),
                lines.map { it["description"].asText() },
            )
            assertEquals(listOf("Đêm", "Đêm", "Đêm", "Lần", "Lần"), lines.map { it["unit"].asText() })
            assertEquals(listOf(2, 1, 1, 1, 1), lines.map { it["quantity"].asInt() })
            assertEquals(listOf(-62_500L, -37_500L, 100_000L, 200_000L, 250_000L), lines.map { it["unitPrice"].asLong() }.sorted())
            assertEquals(listOf(-5_000L, -3_000L, 8_000L, 16_000L, 40_000L), lines.map { it["vatAmount"].asLong() }.sorted())
            assertEquals(700_000, invoice["baseAmount"].asLong())
            assertEquals(756_000, invoice["total"].asLong())
            // The lines follow the folio as they are, so the draft issues without a rebuild.
            val issued =
                call(
                    post("$base/${invoice["id"].asText()}/manual-issued"),
                    accountant,
                    mapOf("serial" to "1C26TYY", "invoiceNo" to "0000031"),
                )
            assertEquals("ISSUED", issued["status"].asText())
            assertEquals(5, issued["lines"].size())
            // An hourly room is not sold by the night and keeps its folio line.
            stay("bk-2-r1", "HOUR", 500_000)
            val hourly = call(post(base), accountant, mapOf("bookingId" to "bk-2"), 201)["lines"]
            assertEquals(listOf("Room 101", "Room 102", "Voucher", "Voucher"), hourly.map { it["description"].asText() })
            assertEquals(listOf("Lần", "Lần", "Lần", "Lần"), hourly.map { it["unit"].asText() })
        }

        @Test fun `the folio replaces lines typed by hand on a booking invoice and an unrelated invoice keeps its own`() {
            vat(true, 10)
            val typed =
                mapOf(
                    "bookingId" to "bk-2",
                    "vatPercent" to 8,
                    "lines" to listOf(mapOf("description" to "Tien phong", "quantity" to 1, "unitPrice" to 400_000)),
                )
            val id = call(post(base), accountant, typed, 201)["id"].asText()
            val manual = call(post(base), accountant, mapOf("buyerName" to "A", "baseAmount" to 100_000), 201)["id"].asText()

            val draft = checkoutDraft.execute(CreateCheckoutDraftCommand("hotel-a", "bk-2")).single()
            assertEquals(id, draft.id)
            // The invoice keeps the rate it was drafted with; its folio lines keep the 8% the folio charged.
            assertEquals(8, draft.vatPercent)
            assertEquals(700_000, draft.baseAmount)
            assertEquals(756_000, draft.total)
            raw(get("$base/$manual/export"), accountant)
            assertEquals(110_000, call(get("$base/$manual"), receptionist)["total"].asLong())
        }

        @Test fun `MISA previews the folio as it is now and refuses to issue a folio that changed since`() {
            misaPolicy()
            saveProvider()
            val id = call(post(base), accountant, mapOf("bookingId" to "bk-1"), 201)["id"].asText()
            charge("bk-1", "SERVICE", "Minibar", 150_000)
            val reviewed = call(post("$base/$id/preview"), accountant)
            assertEquals("REVIEWED", reviewed["status"].asText())
            assertEquals(5, reviewed["lines"].size())
            assertEquals(850_000, reviewed["baseAmount"].asLong())

            charge("bk-1", "SURCHARGE", "Late checkout", 200_000)
            call(post("$base/$id/issue"), accountant, expected = 409).let {
                assertEquals("EINVOICE_FOLIO_CHANGED", it["code"].asText())
            }
            assertEquals(0, misa.submitted.size)
            assertEquals("REVIEWED", call(get("$base/$id"), receptionist)["status"].asText())
            assertEquals(1_050_000, call(post("$base/$id/preview"), accountant)["baseAmount"].asLong())
            val waiting = call(post("$base/$id/issue"), accountant)
            assertEquals("AWAITING_SIGNATURE", waiting["status"].asText())
            assertEquals(1, misa.submitted.size)

            // Once MISA holds it, the invoice stays as sent.
            charge("bk-1", "SERVICE", "Laundry", 50_000)
            assertEquals(1_050_000, checkoutDraft.execute(CreateCheckoutDraftCommand("hotel-a", "bk-1")).single().baseAmount)
        }

        @Test fun `MISA preview and issue wait for the signature and reconcile to ISSUED`() {
            misaPolicy()
            saveProvider()
            val id = call(post(base), accountant, mapOf("bookingId" to "bk-1"), 201)["id"].asText()
            call(
                post("$base/$id/issue"),
                accountant,
                expected = 409,
            ).let { assertEquals("EINVOICE_INVALID_TRANSITION", it["code"].asText()) }
            misa.templates = listOf(MisaTemplate("2C26TYY", "1", "Other"))
            call(post("$base/$id/preview"), accountant, expected = 409).let {
                assertEquals("MISA_TEMPLATE_NOT_AVAILABLE", it["params"]["providerCode"].asText())
            }
            misa.templates = listOf(MisaTemplate("1C26TYY", "1", "Hoa don GTGT"))
            val reviewed = call(post("$base/$id/preview"), accountant)
            assertEquals("REVIEWED", reviewed["status"].asText())
            assertTrue(reviewed["previewUrl"].asText().startsWith("https://view.example.test/"))
            call(patch("$base/$id"), accountant, mapOf("note" to "x"), 409)

            val waiting = call(post("$base/$id/issue"), accountant)
            assertEquals("AWAITING_SIGNATURE", waiting["status"].asText())
            assertEquals(waiting["providerRefId"].asText(), waiting["providerExternalId"].asText())
            assertEquals(waiting["updatedAt"], call(post("$base/$id/issue"), accountant)["updatedAt"])
            assertEquals(1, misa.submitted.size)

            misa.draft = MisaDraftStatus("ref", 3, "tx-1", "0000007", null, "LOOKUP-7", null)
            misa.status = MisaStatus("tx-1", 1, null, "0000007", "2026-09-25")
            val issued = call(post("$base/$id/reconcile"), accountant)
            assertEquals("ISSUED", issued["status"].asText())
            assertEquals("RECONCILE", issued["statusSource"].asText())
            assertEquals("0000007", issued["invoiceNo"].asText())
            assertEquals("LOOKUP-7", issued["lookupCode"].asText())
            assertEquals("https://lookup.example.test/tx-1", issued["lookupUrl"].asText())
            assertEquals("tx-1", issued["providerTransactionId"].asText())
            assertEquals(Instant.parse("2026-09-24T17:00:00Z"), Instant.parse(issued["issuedAt"].asText()))
            // Cancelled in MISA: the operator cancels it here with a reason, and nothing is sent to MISA.
            val cancelled = call(post("$base/$id/cancel"), accountant, mapOf("reason" to "Cancelled in MISA"))
            assertEquals("CANCELLED", cancelled["status"].asText())
            assertEquals("Cancelled in MISA", cancelled["cancelReason"].asText())
            assertEquals(
                listOf("ISSUE", "PREVIEW", "PUBLISH_VIEW", "STATUS", "STATUS", "TEMPLATES", "TEMPLATES"),
                jdbc.queryForList(
                    "select action from einvoice_provider_attempts where einvoice_id=? order by action",
                    String::class.java,
                    id,
                ),
            )
            assertEquals(0, count("select count(*) from einvoice_provider_attempts where request::text like '%Guest hotel-a%'"))
        }

        @Test fun `an ambiguous submission blocks retries until a reconcile settles it`() {
            misaPolicy()
            saveProvider()
            val id = call(post(base), accountant, mapOf("bookingId" to "bk-1"), 201)["id"].asText()
            call(post("$base/$id/preview"), accountant)
            misa.submitFailure = ProviderGatewayFailure("MISA_CONNECTION_FAILED", "down", true)
            call(post("$base/$id/issue"), accountant, expected = 409).let { assertEquals("EINVOICE_OUTCOME_UNKNOWN", it["code"].asText()) }
            val unknown = call(get("$base/$id"), accountant)
            assertEquals("FAILED", unknown["status"].asText())
            assertTrue(unknown["providerOutcomeUnknown"].asBoolean())
            misa.submitFailure = null
            for (action in listOf("issue", "preview")) {
                assertEquals("EINVOICE_OUTCOME_UNKNOWN", call(post("$base/$id/$action"), accountant, expected = 409)["code"].asText())
            }
            call(patch("$base/$id"), accountant, mapOf("note" to "x"), 409)
            call(delete("$base/$id"), accountant, expected = 409)
            assertEquals(1, misa.submitted.size)
            assertEquals(1, count("select count(*) from einvoice_provider_attempts where action='ISSUE' and status='FAILED'"))

            // MISA holds the unsigned draft: the invoice waits for the signature again.
            misa.draft = MisaDraftStatus("ref", 0, null, null, null, null, null)
            val settled = call(post("$base/$id/reconcile"), accountant)
            assertEquals("AWAITING_SIGNATURE", settled["status"].asText())
            assertFalse(settled["providerOutcomeUnknown"].asBoolean())

            // An explicit rejection is a provider error, not an unknown outcome.
            val other = call(post(base), accountant, mapOf("bookingId" to "bk-2"), 201)["id"].asText()
            call(post("$base/$other/preview"), accountant)
            misa.submitFailure = ProviderGatewayFailure("DuplicateInvoiceRefID", "rejected", false)
            call(post("$base/$other/issue"), accountant, expected = 502).let {
                assertEquals("EINVOICE_PROVIDER_ERROR", it["code"].asText())
                assertEquals("DuplicateInvoiceRefID", it["params"]["providerCode"].asText())
            }
            val failed = call(get("$base/$other"), accountant)
            assertEquals("FAILED", failed["status"].asText())
            assertFalse(failed["providerOutcomeUnknown"].asBoolean())
            // A FAILED invoice needs a fresh preview before it is sent again.
            call(post("$base/$other/issue"), accountant, expected = 409)
            misa.submitFailure = null
            call(post("$base/$other/preview"), accountant)
            assertEquals("AWAITING_SIGNATURE", call(post("$base/$other/issue"), accountant)["status"].asText())
        }

        @Test fun `the job fails stale claims and issues due PROCESSING invoices`() {
            misaPolicy()
            saveProvider()
            val t0 = clock.now
            val id = call(post(base), accountant, mapOf("bookingId" to "bk-1"), 201)["id"].asText()
            call(post("$base/$id/preview"), accountant)
            call(post("$base/$id/issue"), accountant)
            misa.draft = MisaDraftStatus("ref", 3, "tx-9", null, null, null, null)
            misa.status = MisaStatus("tx-9", 0, null, null, null)
            val processing = call(post("$base/$id/reconcile"), accountant)
            assertEquals("PROCESSING", processing["status"].asText())
            assertEquals(t0.plusSeconds(60), Instant.parse(processing["nextReconcileAt"].asText()))

            val stale = call(post(base), accountant, mapOf("bookingId" to "bk-2"), 201)["id"].asText()
            jdbc.update("update einvoices set status='ISSUING', next_reconcile_at=? where id=?", Timestamp.from(t0.plusSeconds(30)), stale)

            assertEquals(0, reconcileDue.execute())
            clock.now = t0.plusSeconds(61)
            misa.status = MisaStatus("tx-9", 1, null, "0000009", null)
            assertEquals(2, reconcileDue.execute())
            val issued = call(get("$base/$id"), accountant)
            assertEquals("ISSUED", issued["status"].asText())
            assertEquals("0000009", issued["invoiceNo"].asText())
            assertEquals(1, issued["reconcileAttempts"].asInt())
            val failed = call(get("$base/$stale"), accountant)
            assertEquals("FAILED", failed["status"].asText())
            assertTrue(failed["providerOutcomeUnknown"].asBoolean())
            assertEquals(
                1,
                count("select count(*) from einvoice_provider_attempts where einvoice_id='$stale' and error_code='MISA_ISSUE_STALE'"),
            )
            assertEquals(0, reconcileDue.execute())
        }

        @Test fun `an invoice the job gave up on reconciles by hand from its TransactionID`() {
            misaPolicy()
            saveProvider()
            val t0 = clock.now
            val id = call(post(base), accountant, mapOf("bookingId" to "bk-1"), 201)["id"].asText()
            call(post("$base/$id/preview"), accountant)
            call(post("$base/$id/issue"), accountant)
            misa.draft = MisaDraftStatus("ref", 3, "tx-5", null, null, null, null)
            call(post("$base/$id/reconcile"), accountant)
            jdbc.update("update einvoices set reconcile_attempts=20 where id=?", id)
            clock.now = t0.plusSeconds(61)
            assertEquals(1, reconcileDue.execute())
            val gaveUp = call(get("$base/$id"), accountant)
            assertEquals("FAILED", gaveUp["status"].asText())
            assertFalse(gaveUp["providerOutcomeUnknown"].asBoolean())
            assertEquals(
                1,
                count("select count(*) from einvoice_provider_attempts where einvoice_id='$id' and error_code='MISA_RECONCILE_LIMIT'"),
            )

            // MISA is still processing: PROCESSING again, but the job keeps its 20-attempt limit.
            misa.status = MisaStatus("tx-5", 0, null, null, null)
            assertEquals("PROCESSING", call(post("$base/$id/reconcile"), accountant)["status"].asText())
            clock.now = clock.now.plusSeconds(61)
            assertEquals(1, reconcileDue.execute())
            assertEquals("FAILED", call(get("$base/$id"), accountant)["status"].asText())
            // MISA issued it: the operator's reconcile settles it.
            misa.status = MisaStatus("tx-5", 1, null, "0000005", null)
            val issued = call(post("$base/$id/reconcile"), accountant)
            assertEquals("ISSUED", issued["status"].asText())
            assertEquals("RECONCILE", issued["statusSource"].asText())
            assertEquals("0000005", issued["invoiceNo"].asText())
            assertEquals(1, misa.submitted.size)
        }

        @Test fun `a FAILED invoice with a TransactionID asks MISA before it is previewed or sent again`() {
            misaPolicy()
            saveProvider()
            val t0 = clock.now
            val ids = listOf("bk-1", "bk-2").map { call(post(base), accountant, mapOf("bookingId" to it), 201)["id"].asText() }
            for ((index, id) in ids.withIndex()) {
                call(post("$base/$id/preview"), accountant)
                call(post("$base/$id/issue"), accountant)
                misa.draft = MisaDraftStatus("ref", 3, "tx-$index", null, null, null, null)
                call(post("$base/$id/reconcile"), accountant)
                jdbc.update("update einvoices set reconcile_attempts=20 where id=?", id)
            }
            clock.now = t0.plusSeconds(61)
            assertEquals(2, reconcileDue.execute())
            assertEquals(2, misa.submitted.size)

            // MISA issued the first one after the job gave up: preview settles it, nothing is submitted twice.
            misa.status = MisaStatus("tx-0", 1, null, "0000011", null)
            val issued = call(post("$base/${ids[0]}/preview"), accountant)
            assertEquals("ISSUED", issued["status"].asText())
            assertEquals("0000011", issued["invoiceNo"].asText())
            call(post("$base/${ids[0]}/issue"), accountant)
            // MISA is unreachable: no preview until its status is known.
            misa.status = MisaStatus("tx-1", 0, null, null, null)
            misa.statusFailure = ProviderGatewayFailure("MISA_CONNECTION_FAILED", "down", true)
            call(post("$base/${ids[1]}/preview"), accountant, expected = 502)
            assertEquals("FAILED", call(get("$base/${ids[1]}"), accountant)["status"].asText())
            misa.statusFailure = null
            // MISA still processes the second one: it goes back to PROCESSING and a repeated issue changes nothing.
            assertEquals("PROCESSING", call(post("$base/${ids[1]}/preview"), accountant)["status"].asText())
            assertEquals("PROCESSING", call(post("$base/${ids[1]}/issue"), accountant)["status"].asText())
            assertEquals(2, misa.submitted.size)
            // Only an explicit MISA rejection lets the invoice be previewed and sent again.
            jdbc.update("update einvoices set status='FAILED', next_reconcile_at=null where id=?", ids[1])
            misa.status = MisaStatus("tx-1", -1, "InvoiceRejected", null, null)
            val reviewed = call(post("$base/${ids[1]}/preview"), accountant)
            assertEquals("REVIEWED", reviewed["status"].asText())
            assertTrue(reviewed.path("providerTransactionId").let { it.isNull || it.isMissingNode })
            assertEquals("AWAITING_SIGNATURE", call(post("$base/${ids[1]}/issue"), accountant)["status"].asText())
            assertEquals(3, misa.submitted.size)
            assertEquals(3, misa.submitted.toSet().size)
        }

        @Test fun `an explicit MISA rejection clears the TransactionID cancels locally and resends under a new RefID`() {
            misaPolicy()
            saveProvider()
            // insertone rejected: FAILED with a fresh RefID, cancellable here.
            val rejected = call(post(base), accountant, mapOf("bookingId" to "bk-1"), 201)["id"].asText()
            val firstRef = call(post("$base/$rejected/preview"), accountant)["providerRefId"].asText()
            misa.submitFailure = ProviderGatewayFailure("InvoiceRejected", "rejected", false)
            call(post("$base/$rejected/issue"), accountant, expected = 502)
            val failed = call(get("$base/$rejected"), accountant)
            assertEquals("FAILED", failed["status"].asText())
            assertTrue(failed.path("providerTransactionId").isNull)
            assertTrue(failed.path("providerExternalId").isNull)
            assertTrue(failed["providerRefId"].asText() != firstRef)
            val cancelled = call(post("$base/$rejected/cancel"), accountant, mapOf("reason" to "MISA refused"))
            assertEquals("CANCELLED", cancelled["status"].asText())
            misa.submitFailure = null

            // MISA fails an issued draft (StatusCode −1): the TransactionID is cleared and the resend gets a new RefID.
            val id = call(post(base), accountant, mapOf("bookingId" to "bk-2"), 201)["id"].asText()
            call(post("$base/$id/preview"), accountant)
            call(post("$base/$id/issue"), accountant)
            misa.draft = MisaDraftStatus("ref", 3, "tx-7", null, null, null, null)
            misa.status = MisaStatus("tx-7", -1, "InvoiceRejected", null, null)
            val refused = call(post("$base/$id/reconcile"), accountant)
            assertEquals("FAILED", refused["status"].asText())
            assertTrue(refused.path("providerTransactionId").isNull)
            assertTrue(refused["providerRefId"].asText() != misa.submitted.last())
            call(post("$base/$id/preview"), accountant)
            assertEquals("AWAITING_SIGNATURE", call(post("$base/$id/issue"), accountant)["status"].asText())
            assertEquals(refused["providerRefId"].asText(), misa.submitted.last())
            assertEquals(3, misa.submitted.toSet().size)

            // A failed draft (PublishStatus 2) is a rejection too.
            misa.draft = MisaDraftStatus("ref", 2, null, null, null, null, "DraftRejected")
            val draftFailed = call(post("$base/$id/reconcile"), accountant)
            assertEquals("FAILED", draftFailed["status"].asText())
            assertTrue(draftFailed["providerRefId"].asText() != misa.submitted.last())
        }

        @Test fun `the operator settles MISA by hand by recording the number MISA gave or cancelling with a reason`() {
            misaPolicy()
            saveProvider()
            // Signed in MISA: the unsigned draft is recorded issued with its number.
            val signed = call(post(base), accountant, mapOf("bookingId" to "bk-1"), 201)["id"].asText()
            call(post("$base/$signed/preview"), accountant)
            assertEquals("AWAITING_SIGNATURE", call(post("$base/$signed/issue"), accountant)["status"].asText())
            val recorded =
                call(post("$base/$signed/manual-issued"), accountant, mapOf("serial" to "1C26TYY", "invoiceNo" to "0000021"))
            assertEquals("ISSUED", recorded["status"].asText())
            assertEquals("MANUAL_OPERATOR", recorded["statusSource"].asText())
            assertEquals("0000021", recorded["invoiceNo"].asText())
            call(post("$base/$signed/manual-issued"), accountant, mapOf("serial" to "1C26TYY", "invoiceNo" to "0000021"), 409)

            // Deleted in MISA before it was signed: cancelled here with a reason, and the booking is invoiced again.
            val deleted = call(post(base), accountant, mapOf("bookingId" to "bk-2"), 201)["id"].asText()
            call(post("$base/$deleted/preview"), accountant)
            call(post("$base/$deleted/issue"), accountant)
            call(post("$base/$deleted/cancel"), accountant, mapOf("reason" to " "), 400)
            val cancelled = call(post("$base/$deleted/cancel"), accountant, mapOf("reason" to "Draft deleted in MISA"))
            assertEquals("CANCELLED", cancelled["status"].asText())
            call(post(base), accountant, mapOf("bookingId" to "bk-2"), 201)

            // An unknown outcome settles the same way: recorded issued, or cancelled.
            val unknown =
                listOf("bk-3", null).map { booking ->
                    val input = booking?.let { mapOf("bookingId" to it) } ?: mapOf("buyerName" to "A", "baseAmount" to 50_000)
                    val id = call(post(base), accountant, input, 201)["id"].asText()
                    call(post("$base/$id/preview"), accountant)
                    misa.submitFailure = ProviderGatewayFailure("MISA_CONNECTION_FAILED", "down", true)
                    call(post("$base/$id/issue"), accountant, expected = 409)
                    misa.submitFailure = null
                    id
                }
            val issued =
                call(post("$base/${unknown[0]}/manual-issued"), accountant, mapOf("serial" to "1C26TYY", "invoiceNo" to "0000022"))
            assertEquals("ISSUED", issued["status"].asText())
            assertFalse(issued["providerOutcomeUnknown"].asBoolean())
            val dropped = call(post("$base/${unknown[1]}/cancel"), accountant, mapOf("reason" to "Not in MISA"))
            assertEquals("CANCELLED", dropped["status"].asText())
            assertFalse(dropped["providerOutcomeUnknown"].asBoolean())

            // The job leaves what the operator settled alone.
            clock.now = clock.now.plusSeconds(3_600)
            assertEquals(0, reconcileDue.execute())
            assertEquals(4, misa.submitted.size)
        }

        @Test fun `a draft MISA never received fails the unknown or processing invoice so it can be sent again`() {
            misaPolicy()
            saveProvider()
            val id = call(post(base), accountant, mapOf("bookingId" to "bk-1"), 201)["id"].asText()
            call(post("$base/$id/preview"), accountant)
            misa.submitFailure = ProviderGatewayFailure("MISA_CONNECTION_FAILED", "down", true)
            call(post("$base/$id/issue"), accountant, expected = 409)
            misa.submitFailure = null
            misa.draftFailure = ProviderGatewayFailure("MISA_WEB_DRAFT_DATA_MISSING", "no draft", false)
            val notReceived = call(post("$base/$id/reconcile"), accountant)
            assertEquals("FAILED", notReceived["status"].asText())
            assertFalse(notReceived["providerOutcomeUnknown"].asBoolean())
            assertTrue(notReceived.path("providerExternalId").isNull)
            // MISA never stored it, so the resend keeps the RefID and MISA still refuses a late duplicate.
            call(post("$base/$id/preview"), accountant)
            misa.draftFailure = null
            assertEquals("AWAITING_SIGNATURE", call(post("$base/$id/issue"), accountant)["status"].asText())
            assertEquals(misa.submitted[0], misa.submitted[1])

            // PROCESSING by its draft (no TransactionID yet) whose draft disappeared: FAILED as well.
            misa.draft = MisaDraftStatus("ref", 1, null, null, null, null, null)
            assertEquals("PROCESSING", call(post("$base/$id/reconcile"), accountant)["status"].asText())
            misa.draftFailure = ProviderGatewayFailure("MISA_WEB_DRAFT_DATA_MISSING", "no draft", false)
            assertEquals("FAILED", call(post("$base/$id/reconcile"), accountant)["status"].asText())
            // Waiting for the signature, a missing draft stays a provider error: MISA had confirmed it.
            call(post("$base/$id/preview"), accountant)
            misa.draftFailure = null
            call(post("$base/$id/issue"), accountant)
            misa.draftFailure = ProviderGatewayFailure("MISA_WEB_DRAFT_DATA_MISSING", "no draft", false)
            call(post("$base/$id/reconcile"), accountant, expected = 502)
            assertEquals("AWAITING_SIGNATURE", call(get("$base/$id"), accountant)["status"].asText())
        }

        @Test fun `MISA calls need a saved enabled connection`() {
            misaPolicy()
            val id = call(post(base), accountant, mapOf("bookingId" to "bk-1"), 201)["id"].asText()
            call(post("$base/$id/preview"), accountant, expected = 409).let {
                assertEquals("EINVOICE_PROVIDER_NOT_CONFIGURED", it["code"].asText())
                assertEquals("MISA_CREDENTIALS_INCOMPLETE", it["params"]["providerCode"].asText())
            }
            val disabled = body(enabled = false)
            call(put(provider), owner, disabled + challenge(owner, disabled))
            call(post("$base/$id/preview"), accountant, expected = 409).let {
                assertEquals("MISA_PROVIDER_DISABLED", it["params"]["providerCode"].asText())
            }
            assertTrue(misa.connections.isEmpty())
            // A manual-mode invoice never goes to MISA.
            vat(true, 8)
            einvoiceConfig("MANUAL_DRAFT", null)
            val manual = call(post(base), accountant, mapOf("buyerName" to "A", "baseAmount" to 10_000), 201)["id"].asText()
            call(post("$base/$manual/preview"), accountant, expected = 409).let {
                assertEquals("EINVOICE_PROVIDER_NOT_CONFIGURED", it["code"].asText())
            }
        }

        private fun misaPolicy() {
            vat(true, 8)
            einvoiceConfig("PROVIDER_API", "MISA")
        }

        /** `einvoice.config` is stored whole: configuration rejects a value with a missing field. */
        private fun einvoiceConfig(
            issueMode: String,
            provider: String?,
        ) = policy(
            "einvoice.config",
            json.writeValueAsString(
                mapOf(
                    "issueMode" to issueMode,
                    "provider" to provider,
                    "providerMode" to "SANDBOX",
                    "sellerName" to "Hotel A",
                    "sellerTaxCode" to "0100000000",
                    "sellerAddress" to "Hanoi",
                    "sellerPhone" to "",
                    "sellerEmail" to "",
                    "sellerBankAccount" to "",
                    "sellerBankName" to "",
                    "serial" to "1C26TYY",
                    "template" to "1",
                ),
            ),
        )

        /** Transfers the booking's whole balance to [partyName]'s receivable (DIRECT_BILL) and returns the debt id. */
        private fun transfer(
            bookingId: String,
            partyName: String,
        ): String {
            val folio = "/api/billing/accommodations/hotel-a/bookings/$bookingId"
            val balance = call(get("$folio/folio"), owner)["balance"].asLong()
            return call(
                post("$folio/receivable-transfers").header("Idempotency-Key", "transfer-$bookingId"),
                owner,
                mapOf("amount" to balance, "partyName" to partyName),
                201,
            )["payment"]["debtId"].asText()
        }

        private fun vat(
            enabled: Boolean,
            percent: Int,
        ) = policy("tax.vat", "{\"enabled\":$enabled,\"percent\":$percent}")

        private fun policy(
            key: String,
            value: String,
        ) {
            jdbc.update(
                "insert into business_policies(id,accommodation_id,key,value,created_at,updated_at) " +
                    "values (?,'hotel-a',?,cast(? as jsonb),now(),now()) on conflict(accommodation_id,key) " +
                    "do update set value=excluded.value,updated_at=now()",
                "policy-$key",
                key,
                value,
            )
        }

        private fun providerBody(
            endpoint: String = ENDPOINT,
            username: String = "misa-user",
        ) = body(endpoint = endpoint, username = username)

        private fun body(
            endpoint: String = ENDPOINT,
            enabled: Boolean = true,
            username: String = "misa-user",
        ): Map<String, Any?> =
            mapOf(
                "endpoint" to endpoint,
                "enabled" to enabled,
                "taxCode" to "0100000000",
                "username" to username,
                "clientId" to "client-1",
                "clientSecret" to "s3cret",
                "password" to "pass-1",
            )

        private fun saveProvider(): JsonNode = call(put(provider), owner, providerBody() + challenge(owner, providerBody()))

        /** Requests a code for [body] and returns the proof fields of the verified request. */
        private fun challenge(
            token: String,
            body: Map<String, Any?>?,
            path: String = "$provider/challenge",
        ): Map<String, String> {
            clock.now = clock.now.plusSeconds(61)
            val id = call(post(path), token, body)["challengeId"].asText()
            return mapOf("challengeId" to id, "code" to mail.codes.last())
        }

        private fun count(sql: String) = jdbc.queryForObject(sql, Int::class.java)

        private fun charge(
            bookingId: String,
            type: String,
            description: String,
            amount: Long,
        ) {
            postCharge.execute(
                PostChargeCommand("hotel-a", bookingId, type, null, null, description, 1, amount, originReservationId = "$bookingId-r1"),
            )
        }

        private fun roomCatalog() {
            jdbc.update(
                "insert into floors(id,accommodation_id,code,name,created_at,updated_at) values ('floor-a','hotel-a','F1','F1',now(),now())",
            )
            jdbc.update(
                "insert into room_statuses(id,accommodation_id,code,name,created_at,updated_at) " +
                    "values ('status-a','hotel-a','READY','Ready',now(),now())",
            )
            jdbc.update(
                "insert into room_types(id,accommodation_id,code,name,standard_adult,standard_children,max_adult,max_children," +
                    "created_at,updated_at) values ('type-dlx','hotel-a','DLX','Deluxe',2,0,2,0,now(),now())",
            )
            jdbc.update(
                "insert into rooms(id,accommodation_id,code,room_type_id,floor_id,room_status_id,created_at,updated_at) " +
                    "values ('room-101','hotel-a','101','type-dlx','floor-a','status-a',now(),now())",
            )
        }

        /** A booking room priced on consecutive nights from 3 October 2026, as booking stores it. */
        private fun stay(
            id: String,
            ratePlan: String,
            vararg nights: Long,
        ) {
            val dates =
                nights.mapIndexed { index, amount ->
                    """{"date":"${LocalDate.of(2026, 10, 3).plusDays(index.toLong())}","amount":$amount}"""
                }
            jdbc.update(
                "update reservations set room_type_id='type-dlx',room_id='room-101',rate_plan=?,base_amount=?,room_total=?," +
                    "priced_dates=cast(? as jsonb) where id=?",
                ratePlan,
                nights.first(),
                nights.sum(),
                dates.joinToString(",", "[", "]"),
                id,
            )
        }

        private fun booking(
            id: String,
            scope: String,
        ) {
            jdbc.update(
                "insert into bookings(id,accommodation_id,code,booker_guest_id,source,status,check_in_at,check_out_at," +
                    "checked_in_at,created_by_actor_type,created_by_actor_id,created_at,updated_at) " +
                    "values (?,?,?,?,'DIRECT','CHECKED_IN',?,?,?,'OWNER','owner',now(),now())",
                id,
                scope,
                id.uppercase(),
                "guest-$scope",
                Timestamp.from(START.minus(Duration.ofHours(1))),
                Timestamp.from(START.plus(Duration.ofDays(2))),
                Timestamp.from(START),
            )
        }

        private fun staff(
            id: String,
            permissions: List<String>,
        ) {
            jdbc.update(
                "insert into accommodation_staffs(id,accommodation_id,email,name,is_active,role_codes,permission_codes,created_at," +
                    "updated_at) values (?,'hotel-a',?,?,true,ARRAY[]::text[],ARRAY[]::text[],now(),now())",
                id,
                "$id@example.test",
                id,
            )
            jdbc.update(
                "insert into auth_staff_credentials(staff_id,accommodation_id,login_identity_id,created_at,updated_at) " +
                    "values (?,'hotel-a',?,now(),now())",
                id,
                LoginIdentityFixture.forStaff(jdbc, id, passwords.passwordHash("correct-password-123")),
            )
            jdbc.update(
                "insert into authorization_staff_access(staff_id,accommodation_id,revision,created_at,updated_at) " +
                    "values (?,'hotel-a',0,now(),now())",
                id,
            )
            for (permission in permissions) {
                jdbc.update(
                    "insert into authorization_staff_permissions(staff_id,accommodation_id,permission_code) values (?,'hotel-a',?)",
                    id,
                    permission,
                )
            }
        }

        private fun raw(
            request: MockHttpServletRequestBuilder,
            token: String?,
        ): MockHttpServletResponse {
            if (token != null) request.header("Authorization", "Bearer $token")
            return mvc.perform(request).andReturn().response
        }

        private fun call(
            request: MockHttpServletRequestBuilder,
            token: String?,
            body: Any? = null,
            expected: Int = 200,
        ): JsonNode {
            if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(body))
            val response = raw(request, token)
            assertEquals(expected, response.status, "$request: ${response.contentAsString}")
            val text = if (response.contentType?.startsWith("application/json") == false) "" else response.contentAsString
            return if (text.isBlank()) json.createObjectNode() else json.readTree(text)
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
    }
