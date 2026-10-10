package com.diid.stayflow.einvoice

import com.diid.stayflow.einvoice.EinvoiceTestInvoices.invoice
import com.diid.stayflow.einvoice.adapter.outbound.misa.HttpMisaGateway
import com.diid.stayflow.einvoice.adapter.outbound.misa.MisaPayloads
import com.diid.stayflow.einvoice.application.port.outbound.MisaConnection
import com.diid.stayflow.einvoice.application.port.outbound.MisaTemplate
import com.diid.stayflow.einvoice.application.port.outbound.ProviderGatewayFailure
import com.diid.stayflow.einvoice.domain.model.EinvoiceBuyer
import com.diid.stayflow.einvoice.domain.model.EinvoiceStatus
import com.diid.stayflow.einvoice.domain.model.ProviderMode
import com.diid.stayflow.einvoice.domain.model.ProviderSecret
import com.diid.stayflow.einvoice.domain.service.DraftLine
import com.diid.stayflow.einvoice.domain.service.LineVat
import com.fasterxml.jackson.databind.ObjectMapper
import com.sun.net.httpserver.HttpServer
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.net.InetSocketAddress
import java.time.LocalDate
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CopyOnWriteArrayList

/** The MISA gateway against a local stub server on 127.0.0.1; no request ever leaves the machine. */
class HttpMisaGatewayTest {
    private data class Seen(
        val method: String,
        val path: String,
        val headers: Map<String, String?>,
        val body: String,
    )

    private val json = ObjectMapper()
    private val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
    private val routes = ConcurrentHashMap<String, Pair<Int, String>>()
    private val seen = CopyOnWriteArrayList<Seen>()
    private val base get() = "http://127.0.0.1:${server.address.port}"
    private val gateway get() = HttpMisaGateway("$base/web-sandbox", "$base/web-production")
    private val date = LocalDate.of(2026, 9, 25)

    init {
        server.createContext("/") { exchange ->
            val path = exchange.requestURI.rawPath
            val headers =
                listOf("ClientID", "ClientSecret", "Authorization", "TaxCode", "Content-Type").associateWith {
                    exchange.requestHeaders.getFirst(it)
                }
            seen +=
                Seen(
                    exchange.requestMethod,
                    path + (
                        exchange.requestURI.rawQuery?.let {
                            "?$it"
                        } ?: ""
                    ),
                    headers,
                    exchange.requestBody.readAllBytes().decodeToString(),
                )
            val (status, body) = routes[path] ?: (404 to "")
            val bytes = body.toByteArray()
            exchange.sendResponseHeaders(status, if (bytes.isEmpty()) -1 else bytes.size.toLong())
            exchange.responseBody.use { if (bytes.isNotEmpty()) it.write(bytes) }
        }
        server.start()
        routes["/dev/invoice/token"] = 200 to """{"Success":true,"Data":"dev-token"}"""
        routes["/web-sandbox/oauth"] =
            200 to """{"access_token":"web-token","CompanyID":"12","OrganizationUnitID":"org-1","UserID":"user-1"}"""
        routes["/web-sandbox/v3common/code/template"] =
            200 to
            """{"success":true,"data":"[{\"InvTemplateNo\":\"1\",\"InvSeries\":\"1C26TYY\",\"IPTemplateID\":\"tpl-9\",\"InvoiceType\":1}]"}"""
    }

    @AfterEach fun stop() = server.stop(0)

    private fun connection(mode: ProviderMode = ProviderMode.SANDBOX) =
        MisaConnection("$base/dev", mode, "0100000000", "misa-user", ProviderSecret("cid", "csecret", "pw&1"))

    @Test fun `templates authenticate with client headers and read the series list`() {
        routes["/dev/invoice/templates"] =
            200 to
            """{"Success":true,"Data":"[{\"InvSeries\":\"1C26TYY\",\"InvTemplateNo\":\"1\",\"InvTemplateName\":\"Hoa don GTGT\"},{\"Other\":1}]"}"""
        assertEquals(listOf(MisaTemplate("1C26TYY", "1", "Hoa don GTGT")), gateway.templates(connection(), 2026))
        val token = seen.first()
        assertEquals("/dev/invoice/token", token.path)
        assertEquals("cid", token.headers["ClientID"])
        assertEquals("csecret", token.headers["ClientSecret"])
        assertEquals(
            mapOf("taxcode" to "0100000000", "username" to "misa-user", "password" to "pw&1"),
            json.readValue(token.body, Map::class.java),
        )
        val call = seen.last()
        assertEquals("GET", call.method)
        assertEquals("/dev/invoice/templates?invoiceWithCode=true&ticket=false&year=2026", call.path)
        assertEquals("Bearer dev-token", call.headers["Authorization"])
        assertNull(call.headers["ClientSecret"])
    }

    @Test fun `a rejected token names MISA's code and is never ambiguous`() {
        routes["/dev/invoice/token"] = 200 to """{"Success":false,"ErrorCode":"InvalidTokenCode","DescriptionErrorCode":"bad"}"""
        val failure = assertThrows(ProviderGatewayFailure::class.java) { gateway.templates(connection(), 2026) }
        assertEquals("InvalidTokenCode", failure.code)
        assertFalse(failure.ambiguous)
        routes["/dev/invoice/token"] = 200 to """{"Success":true,"Data":""}"""
        assertEquals("MISA_TOKEN_MISSING", assertThrows(ProviderGatewayFailure::class.java) { gateway.templates(connection(), 2026) }.code)
    }

    @Test fun `preview posts the mapped invoice and returns the view link`() {
        routes["/dev/invoice/unpublishview"] = 200 to """{"Success":true,"Data":"https://view.example.test/p"}"""
        assertEquals("https://view.example.test/p", gateway.preview(connection(), invoice(), date))
        val body = json.readTree(seen.last().body)
        assertEquals("ref-1", body["RefID"].textValue())
        assertEquals("2026-09-25", body["InvDate"].textValue())
        assertEquals(1_080_000, body["TotalAmount"].longValue())
        routes["/dev/invoice/unpublishview"] = 500 to "oops"
        val failure = assertThrows(ProviderGatewayFailure::class.java) { gateway.preview(connection(), invoice(), date) }
        assertEquals("MISA_HTTP_500", failure.code)
        assertFalse(failure.ambiguous)
    }

    @Test fun `submitDraft signs in to the WebApp of the mode and inserts the draft`() {
        routes["/web-sandbox/code/v3sainvoice/insertone"] = 200 to """{"success":true,"data":"{\"ref-1\":{\"Success\":true}}"}"""
        gateway.submitDraft(connection(), invoice(EinvoiceStatus.REVIEWED), date)
        val oauth = seen.first { it.path == "/web-sandbox/oauth" }
        assertEquals("grant_type=password&username=misa-user&password=pw%261", oauth.body)
        assertEquals("0100000000", oauth.headers["TaxCode"])
        val insert = seen.last()
        assertEquals("/web-sandbox/code/v3sainvoice/insertone", insert.path)
        assertEquals("Bearer web-token", insert.headers["Authorization"])
        val body = json.readTree(insert.body)
        assertEquals(12, body["CompanyID"].intValue())
        assertEquals("tpl-9", body["InvoiceTemplateID"].textValue())
        assertEquals("2026-09-25T00:00:00", body["InvDate"].textValue())
        assertTrue(seen.none { it.path.startsWith("/web-production") })
    }

    @Test fun `only a draft insert MISA may have stored is ambiguous`() {
        routes["/web-sandbox/code/v3sainvoice/insertone"] = 502 to ""
        val lost = assertThrows(ProviderGatewayFailure::class.java) { gateway.submitDraft(connection(), invoice(), date) }
        assertEquals("MISA_HTTP_502", lost.code)
        assertTrue(lost.ambiguous)

        routes["/web-sandbox/code/v3sainvoice/insertone"] = 200 to "not json"
        assertTrue(assertThrows(ProviderGatewayFailure::class.java) { gateway.submitDraft(connection(), invoice(), date) }.ambiguous)

        routes["/web-sandbox/code/v3sainvoice/insertone"] = 200 to """{"success":true,"data":null}"""
        val missing = assertThrows(ProviderGatewayFailure::class.java) { gateway.submitDraft(connection(), invoice(), date) }
        assertEquals("MISA_WEB_DRAFT_RESULT_MISSING", missing.code)
        assertTrue(missing.ambiguous)

        routes["/web-sandbox/code/v3sainvoice/insertone"] =
            200 to """{"success":true,"data":{"Success":false,"ErrorCode":"DuplicateInvoiceRefID"}}"""
        val rejected = assertThrows(ProviderGatewayFailure::class.java) { gateway.submitDraft(connection(), invoice(), date) }
        assertEquals("DuplicateInvoiceRefID", rejected.code)
        assertFalse(rejected.ambiguous)

        routes["/web-sandbox/v3common/code/template"] = 200 to """{"success":true,"data":[]}"""
        val template = assertThrows(ProviderGatewayFailure::class.java) { gateway.submitDraft(connection(), invoice(), date) }
        assertEquals("MISA_WEBAPP_TEMPLATE_NOT_FOUND", template.code)
        assertFalse(template.ambiguous)

        server.stop(0)
        val down = assertThrows(ProviderGatewayFailure::class.java) { gateway.templates(connection(), 2026) }
        assertEquals("MISA_CONNECTION_FAILED", down.code)
        assertFalse(down.ambiguous)
    }

    @Test fun `production mode uses the production WebApp`() {
        routes["/web-production/oauth"] = routes.getValue("/web-sandbox/oauth")
        routes["/web-production/v3sainvoice/code/"] =
            200 to
            """{"success":true,"data":"{\"RefID\":\"ref-1\",\"PublishStatus\":\"3\",\"TransactionID\":\"tx-1\",\"InvNo\":\"0000012\"}"}"""
        val status = gateway.draftStatus(connection(ProviderMode.PRODUCTION), "ref 1")
        assertEquals(3, status.publishStatus)
        assertEquals("tx-1", status.transactionId)
        assertEquals("0000012", status.invoiceNo)
        assertEquals("/web-production/v3sainvoice/code/?refID=ref+1", seen.last().path)
        routes["/web-production/v3sainvoice/code/"] = 200 to """{"success":true,"data":{"PublishStatus":9}}"""
        assertEquals(
            "MISA_WEB_DRAFT_STATUS_MISSING",
            assertThrows(ProviderGatewayFailure::class.java) { gateway.draftStatus(connection(ProviderMode.PRODUCTION), "ref-1") }.code,
        )
    }

    @Test fun `status and publish view read the first result`() {
        routes["/dev/invoice/status"] =
            200 to """{"Success":true,"Data":"[{\"TransactionID\":\"tx-1\",\"StatusCode\":1,\"InvNo\":\"0000012\"}]"}"""
        val status = gateway.status(connection(), "tx-1")
        assertEquals(1, status.statusCode)
        assertEquals("0000012", status.invoiceNo)
        assertEquals("[\"tx-1\"]", seen.last().body)
        routes["/dev/invoice/publishview"] = 200 to """{"Success":true,"Data":[{"Link":"https://view.example.test/i"}]}"""
        assertEquals("https://view.example.test/i", gateway.publishView(connection(), "tx-1"))
        routes["/dev/invoice/status"] = 200 to """{"Success":true,"Data":[]}"""
        assertEquals("MISA_RESULT_MISSING", assertThrows(ProviderGatewayFailure::class.java) { gateway.status(connection(), "tx-1") }.code)
    }

    @Test fun `payloads send discounts as positive amounts with stable detail ids`() {
        val invoice =
            invoice(
                drafts =
                    listOf(
                        DraftLine("Room", null, 2, 500_000, "ROOM", "c1"),
                        DraftLine("Voucher", null, 1, -100_000, "DISCOUNT", "d1"),
                    ),
            )

        @Suppress("UNCHECKED_CAST")
        val details = MisaPayloads.invoice(invoice, date)["OriginalInvoiceDetail"] as List<Map<String, Any?>>
        assertEquals(listOf(1, 3), details.map { it["ItemType"] })
        assertEquals(listOf(1_000_000L, 100_000L), details.map { it["Amount"] })
        assertEquals(listOf(80_000L, 8_000L), details.map { it["VATAmount"] })
        val draft = MisaPayloads.webDraft(invoice, date)
        assertEquals(100_000L, draft["TotalDiscountAmount"])
        assertEquals(8, draft["VATRate"])
        assertEquals(1, draft["TypeDiscount"])
        val id = MisaPayloads.deterministicUuid("ref-1", 1)
        assertEquals(id, MisaPayloads.deterministicUuid("ref-1", 1))
        assertTrue(Regex("^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$").matches(id))
        assertFalse(id == MisaPayloads.deterministicUuid("ref-1", 2))
    }

    /**
     * MISA's money formulas (https://doc.meinvoice.vn/api/Document/Invoice_recipe.html), over the details sent:
     * line `AmountOC = UnitPrice × Quantity`, `AmountWithoutVATOC = AmountOC − DiscountAmountOC`; header
     * `TotalSaleAmountOC = Σ AmountOC(ItemType 1) − Σ AmountOC(ItemType 3)`,
     * `TotalDiscountAmountOC = Σ DiscountAmountOC + Σ AmountOC(ItemType 3)`,
     * `TotalAmountWithoutVATOC = TotalSaleAmountOC − Σ DiscountAmountOC`,
     * `TotalVATAmountOC = Σ VATAmountOC(ItemType 1) − Σ VATAmountOC(ItemType 3)`,
     * `TotalAmountOC = TotalAmountWithoutVATOC + TotalVATAmountOC`.
     */
    private fun recipe(details: List<Map<String, Any?>>): Map<String, Long> {
        fun Map<String, Any?>.long(key: String) = (this[key] as Number).toLong()

        fun sum(
            type: Int,
            key: String,
        ) = details.filter { it["ItemType"] == type }.sumOf { it.long(key) }
        details.forEach { line ->
            assertEquals(line.long("UnitPrice") * line.long("Quantity"), line.long("AmountOC"))
            assertEquals(line.long("AmountOC") - line.long("DiscountAmountOC"), line.long("AmountWithoutVATOC"))
        }
        val lineDiscounts = details.sumOf { it.long("DiscountAmountOC") }
        val sale = sum(1, "AmountOC") - sum(3, "AmountOC")
        val withoutVat = sale - lineDiscounts
        val vat = sum(1, "VATAmountOC") - sum(3, "VATAmountOC")
        return mapOf(
            "TotalSaleAmount" to sale,
            "TotalDiscountAmount" to lineDiscounts + sum(3, "AmountOC"),
            "TotalAmountWithoutVAT" to withoutVat,
            "TotalVATAmount" to vat,
            "TotalAmount" to withoutVat + vat,
        )
    }

    /**
     * Both bodies carry [header] (VND, so each `…OC` equals its converted twin) as MISA's formulas derive it from the API
     * details; the WebApp draft shares the field names, its own detail fields are not documented. [rates] are the API
     * `TaxRateInfo` rows (rate name, amount without VAT, VAT); the recipe sums them per rate without saying how an
     * ItemType 3 line counts, so they net discounts as the header totals do and add up to them.
     */
    private fun assertMisaTotals(
        drafts: List<DraftLine>,
        header: Map<String, Long>,
        rates: List<Triple<String, Long, Long>>,
    ) {
        val invoice = invoice(drafts = drafts)
        val api = MisaPayloads.invoice(invoice, date)
        val web = MisaPayloads.webDraft(invoice, date)

        @Suppress("UNCHECKED_CAST")
        val details = api["OriginalInvoiceDetail"] as List<Map<String, Any?>>
        assertEquals(header, recipe(details))
        listOf(api, web).forEach { body ->
            header.forEach { (field, value) ->
                assertEquals(value, body[field], field)
                assertEquals(value, body["${field}OC"], "${field}OC")
            }
        }

        @Suppress("UNCHECKED_CAST")
        val sent = api["TaxRateInfo"] as List<Map<String, Any?>>
        assertEquals(rates, sent.map { Triple(it["VATRateName"], it["AmountWithoutVATOC"], it["VATAmountOC"]) })
        assertEquals(header["TotalAmountWithoutVAT"], rates.sumOf { it.second })
        assertEquals(header["TotalVATAmount"], rates.sumOf { it.third })
    }

    private fun totals(
        sale: Long,
        discount: Long,
        withoutVat: Long,
        vat: Long,
        total: Long,
    ) = mapOf(
        "TotalSaleAmount" to sale,
        "TotalDiscountAmount" to discount,
        "TotalAmountWithoutVAT" to withoutVat,
        "TotalVATAmount" to vat,
        "TotalAmount" to total,
    )

    @Test fun `an invoice without discount sends MISA's totals`() =
        assertMisaTotals(
            listOf(DraftLine("Room", null, 2, 500_000, "ROOM", "c1")),
            totals(sale = 1_000_000, discount = 0, withoutVat = 1_000_000, vat = 80_000, total = 1_080_000),
            listOf(Triple("8%", 1_000_000L, 80_000L)),
        )

    @Test fun `a discount line is an ItemType 3 trade discount netted out of the sale total`() =
        // Sale 1,000,000 − 100,000; discount 0 + 100,000; without VAT = sale − 0 line discounts; VAT 80,000 − 8,000.
        assertMisaTotals(
            listOf(
                DraftLine("Room", null, 2, 500_000, "ROOM", "c1"),
                DraftLine("Voucher", null, 1, -100_000, "DISCOUNT", "d1"),
            ),
            totals(sale = 900_000, discount = 100_000, withoutVat = 900_000, vat = 72_000, total = 972_000),
            listOf(Triple("8%", 900_000L, 72_000L)),
        )

    @Test fun `discounts at several VAT rates net out of each rate and of the totals`() =
        // Sale 1,200,000 − 150,000; discount 150,000; VAT (80,000 + 20,000) − (8,000 + 5,000).
        assertMisaTotals(
            listOf(
                DraftLine("Room", null, 2, 500_000, "ROOM", "c1"),
                DraftLine("Minibar", null, 1, 200_000, "SERVICE", "c2", LineVat(10, 20_000)),
                DraftLine("Voucher", null, 1, -100_000, "DISCOUNT", "d1"),
                DraftLine("Minibar voucher", null, 1, -50_000, "DISCOUNT", "d2", LineVat(10, -5_000)),
            ),
            totals(sale = 1_050_000, discount = 150_000, withoutVat = 1_050_000, vat = 87_000, total = 1_137_000),
            listOf(Triple("8%", 900_000L, 72_000L), Triple("10%", 150_000L, 15_000L)),
        )

    @Test fun `a KCT line adds to the sale total without VAT`() =
        assertMisaTotals(
            listOf(
                DraftLine("Room", null, 1, 500_000, "ROOM", "c1"),
                DraftLine("Spa", null, 1, 60_000, "SERVICE", "c2", LineVat(null, 0)),
            ),
            totals(sale = 560_000, discount = 0, withoutVat = 560_000, vat = 40_000, total = 600_000),
            listOf(Triple("KCT", 60_000L, 0L), Triple("8%", 500_000L, 40_000L)),
        )

    @Test fun `an adjustment line keeps its sign in the preview and in the draft that is issued`() {
        val invoice =
            invoice(
                drafts =
                    listOf(
                        DraftLine("Room", null, 1, 500_000, "ROOM", "c1"),
                        DraftLine("Fee waiver", null, 1, -50_000, "ADJUSTMENT", "a1"),
                    ),
            )

        @Suppress("UNCHECKED_CAST")
        val preview = MisaPayloads.invoice(invoice, date)["OriginalInvoiceDetail"] as List<Map<String, Any?>>

        @Suppress("UNCHECKED_CAST")
        val issue = MisaPayloads.webDraft(invoice, date)["InvoiceDetails"] as List<Map<String, Any?>>
        assertEquals(listOf(500_000L, -50_000L), preview.map { it["UnitPrice"] })
        assertEquals(preview.map { it["UnitPrice"] }, issue.map { it["UnitPrice"] })
        assertEquals(preview.map { it["Amount"] }, issue.map { it["Amount"] })
        assertEquals(preview.map { it["VATAmount"] }, issue.map { it["VATAmount"] })
    }

    @Test fun `a line not subject to VAT goes to MISA as KCT beside the taxed lines`() {
        val invoice =
            invoice(
                drafts =
                    listOf(
                        DraftLine("Room", null, 1, 500_000, "ROOM", "c1"),
                        DraftLine("Spa", null, 1, 60_000, "SERVICE", "c2", LineVat(null, 0)),
                    ),
            )
        val api = MisaPayloads.invoice(invoice, date)

        @Suppress("UNCHECKED_CAST")
        val details = api["OriginalInvoiceDetail"] as List<Map<String, Any?>>
        assertEquals(listOf("8%", "KCT"), details.map { it["VATRateName"] })
        assertEquals(listOf(40_000L, 0L), details.map { it["VATAmount"] })

        @Suppress("UNCHECKED_CAST")
        val rates = api["TaxRateInfo"] as List<Map<String, Any?>>
        assertEquals(listOf("KCT", "8%"), rates.map { it["VATRateName"] })
        assertEquals(listOf(60_000L, 500_000L), rates.map { it["AmountWithoutVATOC"] })
        val draft = MisaPayloads.webDraft(invoice, date)
        assertEquals(true, draft["IsMoreVATRate"])
        assertNull(draft["VATRate"])
    }

    @Test fun `a company buyer is invoiced under its legal name with the contact person beside it`() {
        val company =
            invoice(buyer = EinvoiceBuyer("Nguyen Van A", legalName = "Cong ty TNHH A", taxCode = "0101234567-001"))
        val api = MisaPayloads.invoice(company, date)
        assertEquals("Cong ty TNHH A", api["BuyerLegalName"])
        assertEquals("0101234567-001", api["BuyerTaxCode"])
        assertEquals("Nguyen Van A", api["BuyerFullName"])
        assertEquals("Nguyen Van A", api["ReceiverName"])
        val web = MisaPayloads.webDraft(company, date)
        assertEquals("Cong ty TNHH A", web["AccountObjectName"])
        assertEquals("Nguyen Van A", web["ContactName"])

        // Without a legal name the tax code holder is the named buyer, as in DiPMS; a person has no legal name.
        val named = MisaPayloads.invoice(invoice(buyer = EinvoiceBuyer("Cong ty B", taxCode = "0101234567")), date)
        assertEquals(listOf("Cong ty B", ""), listOf(named["BuyerLegalName"], named["BuyerFullName"]))
        val person = MisaPayloads.invoice(invoice(buyer = EinvoiceBuyer("Tran Thi C")), date)
        assertEquals(listOf("", "Tran Thi C"), listOf(person["BuyerLegalName"], person["BuyerFullName"]))
        assertEquals("Tran Thi C", MisaPayloads.webDraft(invoice(buyer = EinvoiceBuyer("Tran Thi C")), date)["AccountObjectName"])
    }
}
