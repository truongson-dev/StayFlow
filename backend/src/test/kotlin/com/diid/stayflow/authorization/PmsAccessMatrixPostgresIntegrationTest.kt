package com.diid.stayflow.authorization

import com.diid.stayflow.authentication.LoginIdentityFixture
import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.shared.testing.CapturedVerificationEmail
import com.diid.stayflow.staff.fixture.startFixtureDuty
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
import org.springframework.context.annotation.Import
import org.springframework.http.HttpMethod
import org.springframework.http.MediaType
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request
import java.util.Base64

/**
 * Walks every route of the eight PMS contexts with the same actors: anonymous callers, staff without the route's
 * permission, owners and staff of another accommodation, staff holding only the route's permission, and writes of an
 * accommodation that runs an external PMS (contract 00 §2 and §4, decisions I2 and I6).
 */
@SpringBootTest
@Import(CapturedVerificationEmail.Adapters::class)
@AutoConfigureMockMvc
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@Tag("integration")
class PmsAccessMatrixPostgresIntegrationTest
    @Autowired
    constructor(
        private val mvc: MockMvc,
        private val json: ObjectMapper,
        private val mail: CapturedVerificationEmail,
        private val jdbc: JdbcTemplate,
        private val passwords: PasswordHasher,
    ) {
        companion object {
            @JvmStatic @DynamicPropertySource
            fun properties(registry: DynamicPropertyRegistry) {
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
            }

            private const val PASSWORD = "correct-password-123"

            /** Contexts whose writes only run in native StayFlow mode (contract 00 §2, decision I6). */
            private val GATED = setOf("booking", "billing", "finance", "inventory", "einvoice")

            /** PMS permissions of each role template other than manager, as contract 00 §4 lists them. */
            private val TEMPLATES =
                mapOf(
                    "receptionist" to
                        setOf(
                            "guest.guest.read",
                            "guest.guest.create",
                            "guest.guest.update",
                            "guest.identity.read",
                            "guest.checkin_group.read",
                            "pricing.rate.read",
                            "pricing.season.read",
                            "pricing.voucher.read",
                            "booking.booking.read",
                            "booking.booking.create",
                            "booking.booking.update",
                            "booking.booking.cancel",
                            "booking.stay.check_in",
                            "booking.stay.check_out",
                            "booking.stay.reverse_check_in",
                            "billing.folio.read",
                            "billing.folio.adjust",
                            "billing.payment.create",
                            "billing.folio.transfer_receivable",
                            "finance.cash_shift.read",
                            "finance.cash_shift.open",
                            "finance.cash_shift.close",
                            "finance.cash_entry.read",
                            "finance.cash_entry.create",
                            "finance.debt.read",
                            "finance.business_day.read",
                            "inventory.item.read",
                            "inventory.service_order.read",
                            "inventory.service_order.create",
                            "inventory.service_order.update",
                            "einvoice.invoice.read",
                            "reporting.dashboard.read",
                            "reporting.report.read",
                        ),
                    // Decision I9: a housekeeper sees bookings but never money (no reports, no folio amounts).
                    "housekeeper" to setOf("booking.booking.read"),
                    "accountant" to
                        setOf(
                            "guest.guest.read",
                            "pricing.rate.read",
                            "pricing.season.read",
                            "pricing.voucher.read",
                            "booking.booking.read",
                            "billing.folio.read",
                            "billing.payment.create",
                            "billing.payment.refund",
                            "billing.folio.transfer_receivable",
                            "finance.cash_shift.read",
                            "finance.cash_entry.read",
                            "finance.cash_entry.create",
                            "finance.cash_entry.void",
                            "finance.debt.read",
                            "finance.debt.create",
                            "finance.debt.update",
                            "finance.debt.settle",
                            "finance.business_day.read",
                            "finance.business_day.close",
                            "inventory.supplier.read",
                            "inventory.item.read",
                            "inventory.document.read",
                            "inventory.service_order.read",
                            "inventory.service_order.create",
                            "inventory.service_order.update",
                            "einvoice.invoice.read",
                            "einvoice.invoice.create",
                            "einvoice.invoice.update",
                            "einvoice.invoice.issue",
                            "einvoice.invoice.cancel",
                            "reporting.dashboard.read",
                            "reporting.report.read",
                            "reporting.report.export",
                            "reporting.night_audit.read",
                        ),
                    "storekeeper" to
                        setOf(
                            "finance.debt.read",
                            "inventory.supplier.read",
                            "inventory.supplier.manage",
                            "inventory.item.read",
                            "inventory.item.manage",
                            "inventory.document.read",
                            "inventory.document.create",
                            "inventory.document.post",
                            "inventory.document.void",
                            "inventory.service_order.read",
                            "inventory.service_order.create",
                            "inventory.service_order.update",
                        ),
                )

            private val invoiceBody =
                mapOf(
                    "buyerName" to "Công ty B",
                    "lines" to listOf(mapOf("description" to "Phòng", "quantity" to 1, "unitPrice" to 100_000)),
                )

            /** Every staff route of the PMS contexts with the permissions it needs; `{a}` is the accommodation. */
            private val ROUTES =
                listOf(
                    // guest
                    Route("guest", "GET", "/api/guest/accommodations/{a}/guests", "guest.guest.read"),
                    Route("guest", "GET", "/api/guest/accommodations/{a}/guests/g-1", "guest.guest.read"),
                    Route("guest", "POST", "/api/guest/accommodations/{a}/guests", "guest.guest.create", mapOf("fullName" to "An")),
                    Route("guest", "PATCH", "/api/guest/accommodations/{a}/guests/g-1", "guest.guest.update", mapOf("note" to "x")),
                    Route("guest", "GET", "/api/guest/accommodations/{a}/identities/i-1", "guest.identity.read"),
                    Route("guest", "GET", "/api/guest/accommodations/{a}/checkin-groups/ABC123", "guest.checkin_group.read"),
                    Route("guest", "GET", "/api/guest/accommodations/{a}/checkin-link", "guest.checkin_group.read"),
                    // pricing
                    Route("pricing", "GET", "/api/pricing/accommodations/{a}/room-type-rates", "pricing.rate.read"),
                    Route(
                        "pricing",
                        "PUT",
                        "/api/pricing/accommodations/{a}/room-type-rates/rt-1",
                        "pricing.rate.update",
                        mapOf("priceDay" to 1, "priceFirstHour" to 1, "priceExtraHour" to 1, "priceOvernight" to 1),
                    ),
                    Route("pricing", "GET", "/api/pricing/accommodations/{a}/seasons", "pricing.season.read"),
                    Route(
                        "pricing",
                        "POST",
                        "/api/pricing/accommodations/{a}/seasons",
                        "pricing.season.create",
                        mapOf("name" to "Tết", "fromDate" to "2026-10-01", "toDate" to "2026-10-02", "deltaPct" to 10),
                    ),
                    Route("pricing", "PATCH", "/api/pricing/accommodations/{a}/seasons/s-1", "pricing.season.update", mapOf("name" to "x")),
                    Route("pricing", "DELETE", "/api/pricing/accommodations/{a}/seasons/s-1", "pricing.season.delete"),
                    Route("pricing", "GET", "/api/pricing/accommodations/{a}/vouchers", "pricing.voucher.read"),
                    Route(
                        "pricing",
                        "POST",
                        "/api/pricing/accommodations/{a}/vouchers",
                        "pricing.voucher.create",
                        mapOf("code" to "SALE", "type" to "FIXED", "value" to 1_000),
                    ),
                    Route(
                        "pricing",
                        "PATCH",
                        "/api/pricing/accommodations/{a}/vouchers/v-1",
                        "pricing.voucher.update",
                        mapOf("version" to 0, "value" to 1),
                    ),
                    Route(
                        "pricing",
                        "POST",
                        "/api/pricing/accommodations/{a}/quotes",
                        "booking.booking.read",
                        mapOf(
                            "checkIn" to "2026-10-01T07:00:00Z",
                            "checkOut" to "2026-10-02T05:00:00Z",
                            "rooms" to listOf(mapOf("roomTypeId" to "rt-1")),
                        ),
                        read = true,
                    ),
                    // booking
                    Route("booking", "GET", "/api/booking/accommodations/{a}/bookings", "booking.booking.read"),
                    Route("booking", "GET", "/api/booking/accommodations/{a}/bookings/b-1", "booking.booking.read"),
                    Route(
                        "booking",
                        "GET",
                        "/api/booking/accommodations/{a}/availability?checkIn=2026-10-01T07:00:00Z&checkOut=2026-10-02T05:00:00Z",
                        "booking.booking.read",
                    ),
                    Route(
                        "booking",
                        "GET",
                        "/api/booking/accommodations/{a}/tape-chart?from=2026-10-01&to=2026-10-07",
                        "booking.booking.read",
                    ),
                    Route("booking", "GET", "/api/booking/accommodations/{a}/unassigned-rooms", "booking.booking.read"),
                    Route(
                        "booking",
                        "POST",
                        "/api/booking/accommodations/{a}/bookings",
                        "booking.booking.create",
                        mapOf(
                            "booker" to mapOf("fullName" to "An", "phone" to "0901000001"),
                            "checkIn" to "2026-10-01T07:00:00Z",
                            "checkOut" to "2026-10-02T05:00:00Z",
                            "rooms" to listOf(mapOf("roomTypeId" to "rt-1")),
                        ),
                    ),
                    Route(
                        "booking",
                        "POST",
                        "/api/booking/accommodations/{a}/bookings/walk-in",
                        listOf("booking.booking.create", "booking.stay.check_in"),
                        mapOf(
                            "booker" to mapOf("fullName" to "An", "phone" to "0901000001"),
                            "checkOut" to "2026-10-02T05:00:00Z",
                            "rooms" to listOf(mapOf("roomId" to "r-1")),
                        ),
                    ),
                    Route(
                        "booking",
                        "PATCH",
                        "/api/booking/accommodations/{a}/bookings/b-1",
                        "booking.booking.update",
                        mapOf("version" to 0),
                    ),
                    Route("booking", "POST", "/api/booking/accommodations/{a}/bookings/b-1/confirm", "booking.booking.update"),
                    Route(
                        "booking",
                        "POST",
                        "/api/booking/accommodations/{a}/bookings/b-1/cancel",
                        "booking.booking.cancel",
                        mapOf("reason" to "x"),
                    ),
                    Route(
                        "booking",
                        "POST",
                        "/api/booking/accommodations/{a}/bookings/b-1/rooms/br-1/check-in",
                        "booking.stay.check_in",
                        mapOf("roomId" to "r-1", "people" to listOf(mapOf("fullName" to "An", "ageGroup" to "ADULT"))),
                    ),
                    Route(
                        "booking",
                        "POST",
                        "/api/booking/accommodations/{a}/bookings/b-1/rooms/br-1/check-in/reverse",
                        "booking.stay.reverse_check_in",
                        mapOf("roomStatus" to "READY"),
                    ),
                    Route("booking", "GET", "/api/booking/accommodations/{a}/bookings/b-1/checkout", "booking.booking.read"),
                    Route("booking", "POST", "/api/booking/accommodations/{a}/bookings/b-1/checkout/initiate", "booking.stay.check_out"),
                    Route(
                        "booking",
                        "POST",
                        "/api/booking/accommodations/{a}/bookings/b-1/checkout/charges",
                        "booking.stay.check_out",
                        mapOf("lines" to listOf<Any>()),
                    ),
                    Route(
                        "booking",
                        "POST",
                        "/api/booking/accommodations/{a}/bookings/b-1/checkout/invoice-printed",
                        "booking.stay.check_out",
                    ),
                    Route(
                        "booking",
                        "POST",
                        "/api/booking/accommodations/{a}/bookings/b-1/checkout/key-returned",
                        "booking.stay.check_out",
                    ),
                    Route("booking", "POST", "/api/booking/accommodations/{a}/bookings/b-1/checkout/finalize", "booking.stay.check_out"),
                    Route("booking", "POST", "/api/booking/accommodations/{a}/bookings/b-1/checkout/cancel", "booking.stay.check_out"),
                    // billing
                    Route("billing", "GET", "/api/billing/accommodations/{a}/bookings/b-1/folio", "billing.folio.read"),
                    Route(
                        "billing",
                        "POST",
                        "/api/billing/accommodations/{a}/bookings/b-1/folio/adjustments",
                        "billing.folio.adjust",
                        mapOf("amount" to 1_000, "reason" to "x"),
                    ),
                    Route(
                        "billing",
                        "POST",
                        "/api/billing/accommodations/{a}/bookings/b-1/payments",
                        "billing.payment.create",
                        mapOf("amount" to 1_000, "method" to "CASH"),
                    ),
                    Route(
                        "billing",
                        "POST",
                        "/api/billing/accommodations/{a}/bookings/b-1/refunds",
                        "billing.payment.refund",
                        mapOf("amount" to 1_000, "method" to "CASH"),
                    ),
                    Route(
                        "billing",
                        "GET",
                        "/api/billing/accommodations/{a}/receivable-parties",
                        "billing.folio.transfer_receivable",
                    ),
                    Route(
                        "billing",
                        "POST",
                        "/api/billing/accommodations/{a}/bookings/b-1/receivable-transfers",
                        "billing.folio.transfer_receivable",
                        mapOf("amount" to 1_000, "partyName" to "ACME"),
                    ),
                    // finance
                    Route("finance", "GET", "/api/finance/accommodations/{a}/cash-entries", "finance.cash_entry.read"),
                    Route("finance", "GET", "/api/finance/accommodations/{a}/cash-entries/summary", "finance.cash_entry.read"),
                    Route("finance", "GET", "/api/finance/accommodations/{a}/cash-entries/business-date", "finance.cash_entry.read"),
                    Route("finance", "GET", "/api/finance/accommodations/{a}/business-days/current", "finance.business_day.read"),
                    Route("finance", "GET", "/api/finance/accommodations/{a}/business-days", "finance.business_day.read"),
                    Route("finance", "GET", "/api/finance/accommodations/{a}/business-days/2026-09-24", "finance.business_day.read"),
                    Route(
                        "finance",
                        "POST",
                        "/api/finance/accommodations/{a}/business-days/2026-09-24/close",
                        "finance.business_day.close",
                    ),
                    Route(
                        "finance",
                        "POST",
                        "/api/finance/accommodations/{a}/cash-entries",
                        "finance.cash_entry.create",
                        mapOf("direction" to "IN", "group" to "OTHER", "amount" to 1_000, "method" to "CASH"),
                    ),
                    Route(
                        "finance",
                        "POST",
                        "/api/finance/accommodations/{a}/cash-entries/e-1/void",
                        "finance.cash_entry.void",
                        mapOf<String, Any>(),
                    ),
                    Route("finance", "GET", "/api/finance/accommodations/{a}/debts", "finance.debt.read"),
                    Route("finance", "GET", "/api/finance/accommodations/{a}/debts/summary", "finance.debt.read"),
                    Route(
                        "finance",
                        "POST",
                        "/api/finance/accommodations/{a}/debts",
                        "finance.debt.create",
                        mapOf("kind" to "AR", "partyName" to "A", "total" to 1_000),
                    ),
                    Route("finance", "PATCH", "/api/finance/accommodations/{a}/debts/d-1", "finance.debt.update", mapOf("version" to 0)),
                    Route("finance", "POST", "/api/finance/accommodations/{a}/debts/d-1/void", "finance.debt.update", mapOf<String, Any>()),
                    Route(
                        "finance",
                        "POST",
                        "/api/finance/accommodations/{a}/debts/d-1/settlements",
                        "finance.debt.settle",
                        mapOf("amount" to 1_000, "method" to "CASH"),
                    ),
                    Route("finance", "GET", "/api/finance/accommodations/{a}/cash-shifts", "finance.cash_shift.read"),
                    Route("finance", "GET", "/api/finance/accommodations/{a}/cash-shifts/current", "finance.cash_shift.read"),
                    Route("finance", "GET", "/api/finance/accommodations/{a}/cash-shifts/s-1", "finance.cash_shift.read"),
                    Route(
                        "finance",
                        "POST",
                        "/api/finance/accommodations/{a}/cash-shifts",
                        "finance.cash_shift.open",
                        mapOf("openingCash" to 0),
                    ),
                    Route(
                        "finance",
                        "POST",
                        "/api/finance/accommodations/{a}/cash-shifts/s-1/close",
                        "finance.cash_shift.close",
                        mapOf("closeMethod" to "QUICK_SYSTEM"),
                    ),
                    // inventory
                    Route("inventory", "GET", "/api/inventory/accommodations/{a}/service-orders", "inventory.service_order.read"),
                    Route("inventory", "GET", "/api/inventory/accommodations/{a}/service-orders/o-1", "inventory.service_order.read"),
                    Route(
                        "inventory",
                        "POST",
                        "/api/inventory/accommodations/{a}/service-orders",
                        "inventory.service_order.create",
                        mapOf("type" to "FNB", "customerName" to "An", "items" to listOf(mapOf("itemId" to "i-1", "qty" to 1))),
                    ),
                    Route(
                        "inventory",
                        "PATCH",
                        "/api/inventory/accommodations/{a}/service-orders/o-1",
                        "inventory.service_order.update",
                        mapOf("version" to 0),
                    ),
                    Route(
                        "inventory",
                        "POST",
                        "/api/inventory/accommodations/{a}/service-orders/o-1/status",
                        "inventory.service_order.update",
                        mapOf("status" to "SERVED"),
                    ),
                    Route(
                        "inventory",
                        "POST",
                        "/api/inventory/accommodations/{a}/service-orders/o-1/cancel",
                        "inventory.service_order.update",
                        mapOf<String, Any>(),
                    ),
                    Route("inventory", "GET", "/api/inventory/accommodations/{a}/documents", "inventory.document.read"),
                    Route("inventory", "GET", "/api/inventory/accommodations/{a}/documents/doc-1", "inventory.document.read"),
                    Route(
                        "inventory",
                        "POST",
                        "/api/inventory/accommodations/{a}/documents",
                        "inventory.document.create",
                        mapOf("type" to "IN", "lines" to listOf(mapOf("itemId" to "i-1", "qty" to 1, "unitCost" to 1_000))),
                    ),
                    Route(
                        "inventory",
                        "PATCH",
                        "/api/inventory/accommodations/{a}/documents/doc-1",
                        "inventory.document.create",
                        mapOf("note" to "x"),
                    ),
                    Route("inventory", "POST", "/api/inventory/accommodations/{a}/documents/doc-1/post", "inventory.document.post"),
                    Route(
                        "inventory",
                        "POST",
                        "/api/inventory/accommodations/{a}/documents/doc-1/void",
                        "inventory.document.void",
                        mapOf<String, Any>(),
                    ),
                    Route("inventory", "GET", "/api/inventory/accommodations/{a}/movements", "inventory.document.read"),
                    Route("inventory", "GET", "/api/inventory/accommodations/{a}/items", "inventory.item.read"),
                    Route("inventory", "GET", "/api/inventory/accommodations/{a}/items/i-1", "inventory.item.read"),
                    Route(
                        "inventory",
                        "POST",
                        "/api/inventory/accommodations/{a}/items",
                        "inventory.item.manage",
                        mapOf("name" to "Cola", "type" to "GOODS", "group" to "FNB", "unit" to "chai", "price" to 1_000),
                    ),
                    Route(
                        "inventory",
                        "PATCH",
                        "/api/inventory/accommodations/{a}/items/i-1",
                        "inventory.item.manage",
                        mapOf("name" to "x"),
                    ),
                    Route("inventory", "GET", "/api/inventory/accommodations/{a}/suppliers", "inventory.supplier.read"),
                    Route("inventory", "GET", "/api/inventory/accommodations/{a}/suppliers/sp-1", "inventory.supplier.read"),
                    Route(
                        "inventory",
                        "POST",
                        "/api/inventory/accommodations/{a}/suppliers",
                        "inventory.supplier.manage",
                        mapOf("name" to "NCC"),
                    ),
                    Route(
                        "inventory",
                        "PATCH",
                        "/api/inventory/accommodations/{a}/suppliers/sp-1",
                        "inventory.supplier.manage",
                        mapOf("name" to "x"),
                    ),
                    // einvoice
                    Route("einvoice", "GET", "/api/einvoice/accommodations/{a}/invoices", "einvoice.invoice.read"),
                    Route("einvoice", "GET", "/api/einvoice/accommodations/{a}/invoices/summary", "einvoice.invoice.read"),
                    Route("einvoice", "GET", "/api/einvoice/accommodations/{a}/invoices/inv-1", "einvoice.invoice.read"),
                    Route("einvoice", "POST", "/api/einvoice/accommodations/{a}/invoices", "einvoice.invoice.create", invoiceBody),
                    Route(
                        "einvoice",
                        "PATCH",
                        "/api/einvoice/accommodations/{a}/invoices/inv-1",
                        "einvoice.invoice.update",
                        mapOf("note" to "x"),
                    ),
                    Route("einvoice", "DELETE", "/api/einvoice/accommodations/{a}/invoices/inv-1", "einvoice.invoice.update"),
                    Route(
                        "einvoice",
                        "GET",
                        "/api/einvoice/accommodations/{a}/invoices/inv-1/export",
                        "einvoice.invoice.update",
                        write = true,
                    ),
                    Route(
                        "einvoice",
                        "POST",
                        "/api/einvoice/accommodations/{a}/invoices/inv-1/manual-issued",
                        "einvoice.invoice.issue",
                        mapOf("serial" to "1C26TYY", "invoiceNo" to "1"),
                    ),
                    Route("einvoice", "POST", "/api/einvoice/accommodations/{a}/invoices/inv-1/preview", "einvoice.invoice.issue"),
                    Route("einvoice", "POST", "/api/einvoice/accommodations/{a}/invoices/inv-1/issue", "einvoice.invoice.issue"),
                    Route("einvoice", "POST", "/api/einvoice/accommodations/{a}/invoices/inv-1/reconcile", "einvoice.invoice.issue"),
                    Route(
                        "einvoice",
                        "POST",
                        "/api/einvoice/accommodations/{a}/invoices/inv-1/cancel",
                        "einvoice.invoice.cancel",
                        mapOf<String, Any>(),
                    ),
                    Route("einvoice", "GET", "/api/einvoice/accommodations/{a}/provider", "einvoice.provider.manage"),
                    // reporting
                    Route("reporting", "GET", "/api/reporting/accommodations/{a}/dashboard", "reporting.dashboard.read"),
                    Route("reporting", "GET", "/api/reporting/accommodations/{a}/reports", "reporting.report.read"),
                    Route("reporting", "GET", "/api/reporting/accommodations/{a}/reports/debts", "reporting.report.read"),
                    Route("reporting", "GET", "/api/reporting/accommodations/{a}/reports/debts/export", "reporting.report.export"),
                    Route("reporting", "GET", "/api/reporting/accommodations/{a}/night-audit", "reporting.night_audit.read"),
                )
        }

        data class Route(
            val context: String,
            val method: String,
            val path: String,
            val permissions: List<String>,
            val body: Any? = null,
            val read: Boolean = false,
            val write: Boolean = !read && method != "GET",
        ) {
            constructor(
                context: String,
                method: String,
                path: String,
                permission: String,
                body: Any? = null,
                read: Boolean = false,
                write: Boolean = !read && method != "GET",
            ) : this(context, method, path, listOf(permission), body, read, write)

            fun at(accommodationId: String) = path.replace("{a}", accommodationId)

            override fun toString() = "$method $path"
        }

        private lateinit var ownerA: String
        private lateinit var ownerB: String
        private lateinit var bare: String

        /** hotel-a runs StayFlow, hotel-x (also owner-a's) an external PMS, hotel-b belongs to owner-b. */
        @BeforeEach fun seed() {
            jdbc.execute(
                "TRUNCATE accommodation_owner, auth_login_identities, auth_refresh_sessions, auth_challenges, reservations, rooms, floors, room_statuses CASCADE",
            )
            for (id in listOf("owner-a", "owner-b")) {
                val email = "$id@example.test"
                jdbc.update(
                    "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at,updated_at) " +
                        "values (?,?,?,?,true,now(),now())",
                    id,
                    email,
                    LoginIdentityFixture.forEmail(jdbc, email, passwords.passwordHash(PASSWORD)),
                    id,
                )
            }
            for ((id, owner, profile) in listOf(
                Triple("hotel-a", "owner-a", "StayFlow"),
                Triple("hotel-x", "owner-a", "EXTERNAL"),
                Triple("hotel-b", "owner-b", "StayFlow"),
            )) {
                jdbc.update(
                    "insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) " +
                        "values (?,?,?,?,'test','active',?,now(),now())",
                    id,
                    owner,
                    id,
                    id,
                    profile,
                )
            }
            staff("bare", "hotel-a", emptyList())
            com.diid.stayflow.subscription.SubscribedPropertyFixture
                .assignExisting(jdbc)
            ownerA = login("OWNER", "owner-a@example.test", null)
            ownerB = login("OWNER", "owner-b@example.test", null)
            bare = login("STAFF", "bare@example.test", "hotel-a")
        }

        @Test fun `anonymous callers are unauthenticated on every route`() {
            for (route in ROUTES) {
                val response = send(route, "hotel-a", null)
                assertEquals(401, response.status, "$route: ${response.contentAsString}")
                // Routes behind the security filter chain answer with the shared authentication code.
                assertTrue(code(response) in setOf("${route.context.uppercase()}_UNAUTHENTICATED", "AUTHENTICATION_FAILED"), "$route")
            }
        }

        @Test fun `staff without the route permission are forbidden and foreign callers see no accommodation`() {
            for (route in ROUTES) {
                val forbidden = send(route, "hotel-a", bare)
                assertEquals(403, forbidden.status, "$route: ${forbidden.contentAsString}")
                assertEquals("${route.context.uppercase()}_FORBIDDEN", code(forbidden), "$route")
                for ((token, scope) in listOf(ownerB to "hotel-a", bare to "hotel-b", ownerA to "hotel-b")) {
                    val foreign = send(route, scope, token)
                    assertEquals(404, foreign.status, "$route on $scope: ${foreign.contentAsString}")
                    assertEquals("${route.context.uppercase()}_NOT_FOUND", code(foreign), "$route on $scope")
                }
            }
        }

        @Test fun `each route opens with exactly its permissions`() {
            for (route in ROUTES) {
                grant("bare", "hotel-a", route.permissions)
                val allowed = send(route, "hotel-a", bare)
                assertTrue(allowed.status !in setOf(401, 403), "$route with ${route.permissions}: ${allowed.contentAsString}")
                if (route.permissions.size > 1) {
                    for (missing in route.permissions) {
                        grant("bare", "hotel-a", route.permissions - missing)
                        assertEquals(403, send(route, "hotel-a", bare).status, "$route without $missing")
                    }
                }
                grant("bare", "hotel-a", emptyList())
            }
        }

        @Test fun `off duty staff retain read access but operational permission checks explain the required shift`() {
            jdbc.update("update staff_work_shifts set ended_at=now() where staff_id='bare' and ended_at is null")
            val dutyPermissions =
                jdbc
                    .queryForList(
                        "select code from authorization_permissions where requires_work_shift",
                        String::class.java,
                    ).toSet()
            for (route in ROUTES) {
                grant("bare", "hotel-a", route.permissions)
                val response = send(route, "hotel-a", bare)
                if (route.permissions.any { it in dutyPermissions }) {
                    assertEquals(403, response.status, "$route must require duty")
                    assertEquals("WORK_SHIFT_REQUIRED", code(response), "$route must explain duty instead of missing permission")
                } else {
                    assertTrue(response.status !in setOf(401, 403), "$route must remain available outside duty")
                }
                grant("bare", "hotel-a", emptyList())
            }
        }

        @Test fun `writes of gated contexts and stay quotes need native mode while reads and rate edits stay open`() {
            for (route in ROUTES) {
                val response = send(route, "hotel-x", ownerA)
                val external = "${route.context.uppercase()}_PMS_MODE_EXTERNAL"
                // An external PMS prices its own stays (T11): StayFlow quotes none of them, rates stay editable.
                if ((route.write && route.context in GATED) || route.path.endsWith("/quotes")) {
                    assertEquals(409, response.status, "$route: ${response.contentAsString}")
                    assertEquals(external, code(response), "$route")
                } else {
                    assertTrue(code(response) != external, "$route must not be gated: ${response.contentAsString}")
                }
            }
        }

        @Test fun `role templates grant exactly the contract table and keep money and guest data from the housekeeper`() {
            val granted =
                jdbc
                    .queryForList(
                        "select role_code, permission_code from authorization_role_template_permissions " +
                            "where split_part(permission_code, '.', 1) in ('guest','pricing','booking','billing','finance','inventory'," +
                            "'einvoice','reporting')",
                    ).groupBy({ it["role_code"] as String }, { it["permission_code"] as String })
                    .mapValues { it.value.toSet() }
            val every =
                jdbc
                    .queryForList(
                        "select code from authorization_permissions where staff_assignable and is_active and domain_code in " +
                            "('guest','pricing','booking','billing','finance','inventory','einvoice','reporting')",
                        String::class.java,
                    ).toSet()
            assertEquals(TEMPLATES + ("manager" to every), granted)
            val secret = listOf("guest.", "billing.", "finance.", "einvoice.")
            assertTrue(granted.getValue("housekeeper").none { code -> secret.any(code::startsWith) })
        }

        @Test fun `all staff authenticate without duty and only non managers need to start it`() {
            for ((id, role) in listOf("acc" to "accountant", "store" to "storekeeper", "boss" to "manager")) {
                staff(id, "hotel-a", emptyList())
                jdbc.update(
                    "insert into authorization_staff_roles(staff_id,role_code,accommodation_id) values (?,?,?)",
                    id,
                    role,
                    "hotel-a",
                )
                val signed = signIn("STAFF", "$id@example.test", "hotel-a")
                assertEquals("AUTHENTICATED", signed["status"]?.asText(), role)
                assertEquals(0, jdbc.queryForObject("select count(*) from staff_work_shifts where staff_id=?", Int::class.java, id))
                startFixtureDuty(mvc, json, signed["accessToken"].asText())
                assertEquals(
                    if (role == "manager") 0 else 1,
                    jdbc.queryForObject(
                        "select count(*) from staff_work_shifts where staff_id=? and ended_at is null",
                        Int::class.java,
                        id,
                    ),
                )
            }
        }

        private fun send(
            route: Route,
            accommodationId: String,
            token: String?,
        ): MockHttpServletResponse {
            val builder = request(HttpMethod.valueOf(route.method), route.at(accommodationId))
            if (token != null) builder.header("Authorization", "Bearer $token")
            if (route.method != "GET" && route.method != "DELETE") builder.header("Idempotency-Key", "matrix-key")
            if (route.body != null) builder.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(route.body))
            return mvc.perform(builder).andReturn().response
        }

        private fun code(response: MockHttpServletResponse): String? =
            response.contentAsString
                .takeIf { it.isNotBlank() && response.contentType?.startsWith("application/json") == true }
                ?.let { json.readTree(it)["code"]?.asText() }

        private fun grant(
            staffId: String,
            accommodationId: String,
            permissions: List<String>,
        ) {
            jdbc.update("delete from authorization_staff_permissions where staff_id=? and accommodation_id=?", staffId, accommodationId)
            for (permission in permissions) {
                jdbc.update(
                    "insert into authorization_staff_permissions(staff_id,accommodation_id,permission_code) values (?,?,?)",
                    staffId,
                    accommodationId,
                    permission,
                )
            }
        }

        private fun staff(
            id: String,
            accommodationId: String,
            permissions: List<String>,
        ) {
            jdbc.update(
                "insert into accommodation_staffs(id,accommodation_id,email,name,is_active,role_codes,permission_codes,created_at," +
                    "updated_at) values (?,?,?,?,true,ARRAY[]::text[],ARRAY[]::text[],now(),now())",
                id,
                accommodationId,
                "$id@example.test",
                id,
            )
            jdbc.update(
                "insert into auth_staff_credentials(staff_id,accommodation_id,login_identity_id,created_at,updated_at) " +
                    "values (?,?,?,now(),now())",
                id,
                accommodationId,
                LoginIdentityFixture.forStaff(jdbc, id, passwords.passwordHash(PASSWORD)),
            )
            jdbc.update(
                "insert into authorization_staff_access(staff_id,accommodation_id,revision,created_at,updated_at) values (?,?,0,now(),now())",
                id,
                accommodationId,
            )
            grant(id, accommodationId, permissions)
        }

        private fun call(
            path: String,
            body: Any,
        ): JsonNode {
            val response =
                mvc
                    .perform(post(path).contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(body)))
                    .andReturn()
                    .response
            assertEquals(200, response.status, response.contentAsString)
            return json.readTree(response.contentAsString)
        }

        private fun login(
            type: String,
            email: String,
            scope: String?,
        ): String {
            val signed = signIn(type, email, scope)
            val accessToken = signed["accessToken"].asText()
            startFixtureDuty(mvc, json, accessToken)
            return accessToken
        }

        private fun signIn(
            type: String,
            email: String,
            scope: String?,
        ): JsonNode {
            val credentials = mapOf("type" to type, "email" to email, "password" to PASSWORD, "accommodationId" to scope)
            val challenge = call("/api/authentication/otp/request", credentials)["challengeId"].asText()
            return call("/api/authentication/otp/verify", mapOf("challengeId" to challenge, "code" to mail.code(email)))
        }
    }
