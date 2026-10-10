package com.diid.stayflow.einvoice.adapter.outbound.misa

import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceProviderGateway
import com.diid.stayflow.einvoice.application.port.outbound.MisaConnection
import com.diid.stayflow.einvoice.application.port.outbound.MisaDraftStatus
import com.diid.stayflow.einvoice.application.port.outbound.MisaStatus
import com.diid.stayflow.einvoice.application.port.outbound.MisaTemplate
import com.diid.stayflow.einvoice.application.port.outbound.ProviderGatewayFailure
import com.diid.stayflow.einvoice.domain.model.Einvoice
import com.diid.stayflow.einvoice.domain.model.ProviderMode
import com.fasterxml.jackson.core.JsonProcessingException
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.NullNode
import java.io.IOException
import java.net.URI
import java.net.URLEncoder
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration
import java.time.LocalDate

/**
 * MISA meInvoice client ported from DiPMS `misa-meinvoice.client.ts`. The Developer API base is the stored
 * `integration_configs.endpoint`; the WebApp base follows the provider mode. Redirects are never followed and nothing
 * here logs: credentials, tokens and buyer data only travel in request bodies and headers.
 *
 * A failure is ambiguous only on the WebApp `insertone` request, and only when MISA may have stored the draft anyway:
 * no connection, a timeout, a 5xx or an unreadable answer.
 */
class HttpMisaGateway(
    private val webAppSandboxUrl: String,
    private val webAppProductionUrl: String,
    private val http: HttpClient =
        HttpClient
            .newBuilder()
            .connectTimeout(TIMEOUT)
            .followRedirects(HttpClient.Redirect.NEVER)
            .build(),
) : EinvoiceProviderGateway {
    private val json = ObjectMapper()

    override fun templates(
        connection: MisaConnection,
        year: Int,
    ): List<MisaTemplate> {
        val token = token(connection)
        val body = developer(connection, token, "/invoice/templates?invoiceWithCode=true&ticket=false&year=$year", null)
        val data = parse(body.field("Data", "data"))
        if (!data.isArray) return emptyList()
        return data
            .filter(JsonNode::isObject)
            .map { item ->
                MisaTemplate(
                    item.text("InvSeries", "invSeries").orEmpty(),
                    item.text("InvTemplateNo", "invTemplateNo").orEmpty(),
                    item.text("InvTemplateName", "invTemplateName", "TemplateName", "templateName").orEmpty(),
                )
            }.filter { it.serial.isNotEmpty() || it.template.isNotEmpty() }
    }

    override fun preview(
        connection: MisaConnection,
        invoice: Einvoice,
        invoiceDate: LocalDate,
    ): String {
        val token = token(connection)
        val body = developer(connection, token, "/invoice/unpublishview", MisaPayloads.invoice(invoice, invoiceDate))
        return parse(body.field("Data", "data")).textValueOrNull() ?: fail("MISA_PREVIEW_URL_MISSING", "MISA returned no preview link")
    }

    override fun submitDraft(
        connection: MisaConnection,
        invoice: Einvoice,
        invoiceDate: LocalDate,
    ) {
        val session = webSession(connection)
        val draft = MisaPayloads.webDraft(invoice, invoiceDate)
        val template = webTemplate(connection, session, invoice.template.orEmpty(), invoice.serial)
        val body =
            webApp(
                connection,
                session.token,
                "/code/v3sainvoice/insertone",
                draft +
                    mapOf(
                        "CompanyID" to session.companyId,
                        "OrganizationUnitID" to session.organizationUnitId,
                        "UserID" to session.userId,
                        "InvoiceTemplateID" to template.id,
                        "InvoiceType" to template.invoiceType,
                        "IsInheritFromOldTemplate" to template.inherited,
                    ),
                mayApply = true,
            )
        requireDraftAccepted(body, invoice.providerState.refId)
    }

    override fun draftStatus(
        connection: MisaConnection,
        refId: String,
    ): MisaDraftStatus {
        val session = webSession(connection)
        val body = webApp(connection, session.token, "/v3sainvoice/code/?refID=${encode(refId)}", null)
        val data = parse(body.field("data", "Data"))
        if (!data.isObject) fail("MISA_WEB_DRAFT_DATA_MISSING", "MISA returned no draft data")
        val publishStatus =
            data.number("PublishStatus", "publishStatus")?.takeIf { it in 0..3 }
                ?: fail("MISA_WEB_DRAFT_STATUS_MISSING", "MISA returned no draft status")
        return MisaDraftStatus(
            data.text("RefID", "refID", "refId") ?: refId,
            publishStatus,
            data.text("TransactionID", "transactionID", "transactionId"),
            data.text("InvNo", "invNo"),
            data.text("InvDate", "invDate"),
            data.text("InvoiceCode", "invoiceCode"),
            data.text("ErrorCode", "errorCode"),
        )
    }

    override fun status(
        connection: MisaConnection,
        transactionId: String,
    ): MisaStatus {
        val token = token(connection)
        val body = developer(connection, token, "/invoice/status", listOf(transactionId))
        val result = first(body) ?: fail("MISA_RESULT_MISSING", "MISA returned no invoice result")
        val statusCode =
            result.number("StatusCode", "statusCode")?.takeIf { it in -1..1 }
                ?: fail("MISA_STATUS_MISSING", "MISA returned no valid StatusCode")
        return MisaStatus(
            result.text("TransactionID", "transactionId") ?: transactionId,
            statusCode,
            result.text("ErrorCode", "errorCode"),
            result.text("InvNo", "invNo"),
            result.text("InvDate", "invDate"),
        )
    }

    override fun publishView(
        connection: MisaConnection,
        transactionId: String,
    ): String? {
        val token = token(connection)
        return first(developer(connection, token, "/invoice/publishview", listOf(transactionId)))?.text("Link", "link")
    }

    private fun token(connection: MisaConnection): String {
        val body =
            checked(
                send(
                    connection.endpoint + "/invoice/token",
                    mapOf(
                        "Content-Type" to JSON,
                        "ClientID" to connection.secret.clientId,
                        "ClientSecret" to connection.secret.clientSecret,
                    ),
                    json.writeValueAsString(
                        mapOf("taxcode" to connection.taxCode, "username" to connection.username, "password" to connection.secret.password),
                    ),
                ),
                "MISA_REQUEST_FAILED",
            )
        val data = body.field("Data", "data")
        return data.textValueOrNull()
            ?: data.text("AccessToken", "accessToken", "access_token")
            ?: fail("MISA_TOKEN_MISSING", "MISA returned no access token")
    }

    private fun developer(
        connection: MisaConnection,
        token: String,
        path: String,
        body: Any?,
    ): JsonNode =
        checked(
            send(
                connection.endpoint + path,
                mapOf("Content-Type" to JSON, "ClientID" to connection.secret.clientId, "Authorization" to "Bearer $token"),
                body?.let(json::writeValueAsString),
            ),
            "MISA_REQUEST_FAILED",
        )

    private fun webSession(connection: MisaConnection): WebSession {
        val form =
            listOf("grant_type" to "password", "username" to connection.username, "password" to connection.secret.password)
                .joinToString("&") { (key, value) -> "$key=${encode(value)}" }
        val body =
            send(
                webAppBase(connection) + "/oauth",
                mapOf("Content-Type" to "application/x-www-form-urlencoded", "TaxCode" to connection.taxCode),
                form,
            )
        val token = body.text("access_token", "AccessToken") ?: fail("MISA_WEBAPP_TOKEN_MISSING", "MISA WebApp returned no access token")
        val companyId = body.number("CompanyID", "companyID", "companyId")?.takeIf { it > 0 }
        val organizationUnitId = body.text("OrganizationUnitID", "organizationUnitID", "organizationUnitId")
        val userId = body.text("UserID", "userID", "userId")
        if (companyId == null || organizationUnitId == null || userId == null) {
            fail("MISA_WEBAPP_SESSION_INCOMPLETE", "MISA WebApp returned an incomplete session")
        }
        return WebSession(token, companyId, organizationUnitId, userId)
    }

    private fun webTemplate(
        connection: MisaConnection,
        session: WebSession,
        template: String,
        serial: String,
    ): WebTemplate {
        val body =
            webApp(
                connection,
                session.token,
                "/v3common/code/template",
                mapOf(
                    "TypeInvoice" to 0,
                    "TaxCode" to connection.taxCode,
                    "UserName" to connection.username,
                    "Password" to connection.secret.password,
                ),
            )
        val data = parse(body.field("data", "Data"))
        val selected =
            data.takeIf(JsonNode::isArray)?.firstOrNull { item ->
                item.isObject &&
                    item.text("InvTemplateNo", "invTemplateNo") == template &&
                    item.text("InvSeries", "invSeries") == serial
            } ?: templateNotFound()
        val id = selected.text("IPTemplateID", "ipTemplateID", "ipTemplateId") ?: templateNotFound()
        return WebTemplate(
            id,
            selected.number("InvoiceType", "invoiceType")?.takeIf { it > 0 } ?: 1,
            selected.field("IsInheritFromOldTemplate").let { it.isBoolean && it.booleanValue() },
        )
    }

    private fun templateNotFound(): Nothing = fail("MISA_WEBAPP_TEMPLATE_NOT_FOUND", "MISA WebApp has no template for this serial")

    private fun webApp(
        connection: MisaConnection,
        token: String,
        path: String,
        body: Any?,
        mayApply: Boolean = false,
    ): JsonNode =
        checked(
            send(
                webAppBase(connection) + path,
                mapOf("Content-Type" to JSON, "TaxCode" to connection.taxCode, "Authorization" to "Bearer $token"),
                body?.let(json::writeValueAsString),
                mayApply,
            ),
            "MISA_WEBAPP_REQUEST_FAILED",
        )

    private fun requireDraftAccepted(
        body: JsonNode,
        refId: String,
    ) {
        var result = parse(body.field("data", "Data"))
        if (result.isObject && result.has(refId)) result = parse(result.get(refId))
        if (!result.isObject) fail("MISA_WEB_DRAFT_RESULT_MISSING", "MISA returned no draft result", ambiguous = true)
        if (result.field("Success", "success").let { it.isBoolean && it.booleanValue() }) return
        val (code, message) = detail(result)
        fail(code ?: "MISA_WEB_DRAFT_REJECTED", message ?: "MISA WebApp rejected the draft")
    }

    private fun send(
        url: String,
        headers: Map<String, String>,
        body: String?,
        mayApply: Boolean = false,
    ): JsonNode {
        val response =
            try {
                val request =
                    HttpRequest
                        .newBuilder(URI.create(url))
                        .timeout(TIMEOUT)
                        .apply { headers.forEach(::header) }
                        .apply {
                            if (body == null) GET() else POST(HttpRequest.BodyPublishers.ofString(body, Charsets.UTF_8))
                        }.build()
                http.send(request, HttpResponse.BodyHandlers.ofString(Charsets.UTF_8))
            } catch (_: IOException) {
                fail(CONNECTION_FAILED, CONNECTION_MESSAGE, mayApply)
            } catch (_: IllegalArgumentException) {
                fail(CONNECTION_FAILED, CONNECTION_MESSAGE, mayApply)
            } catch (_: InterruptedException) {
                Thread.currentThread().interrupt()
                fail(CONNECTION_FAILED, CONNECTION_MESSAGE, mayApply)
            }
        val parsed = read(response.body())
        if (response.statusCode() !in 200..299) {
            val (code, message) = detail(parsed)
            fail(
                code ?: "MISA_HTTP_${response.statusCode()}",
                message ?: "MISA answered HTTP ${response.statusCode()}",
                mayApply && (response.statusCode() >= 500 || code == null),
            )
        }
        if (!parsed.isObject) fail("MISA_INVALID_RESPONSE", "MISA returned an invalid response", mayApply)
        return parsed
    }

    private fun checked(
        body: JsonNode,
        fallback: String,
    ): JsonNode {
        if (body.field("Success", "success").let { it.isBoolean && it.booleanValue() }) return body
        val (code, message) = detail(body)
        fail(code ?: fallback, message ?: "MISA rejected the request")
    }

    private fun detail(body: JsonNode): Pair<String?, String?> {
        if (!body.isObject) return null to null
        val raw = body.field("ErrorCode", "errorCode")
        val code =
            if (raw.isArray) {
                raw.filter(JsonNode::isTextual).joinToString(", ") { it.textValue().trim() }.ifBlank { null }
            } else {
                raw.textValueOrNull()
            }
        val message =
            body.text(
                "DescriptionErrorCode",
                "descriptionErrorCode",
                "ErrorMessage",
                "errorMessage",
                "Message",
                "message",
                "error",
                "content",
            )
        return code?.take(200) to message?.take(500)
    }

    private fun first(body: JsonNode): JsonNode? {
        val data = parse(body.field("Data", "data"))
        val candidate = if (data.isArray) data.firstOrNull() else data
        return candidate?.takeIf(JsonNode::isObject)
    }

    private fun parse(node: JsonNode): JsonNode =
        if (node.isTextual) {
            try {
                json.readTree(node.textValue()) ?: node
            } catch (_: JsonProcessingException) {
                node
            }
        } else {
            node
        }

    private fun read(raw: String?): JsonNode =
        if (raw.isNullOrEmpty()) {
            NullNode.instance
        } else {
            try {
                json.readTree(raw) ?: NullNode.instance
            } catch (_: JsonProcessingException) {
                NullNode.instance
            }
        }

    private fun webAppBase(connection: MisaConnection) =
        if (connection.mode == ProviderMode.PRODUCTION) webAppProductionUrl else webAppSandboxUrl

    private fun encode(value: String) = URLEncoder.encode(value, Charsets.UTF_8)

    private fun fail(
        code: String,
        message: String,
        ambiguous: Boolean = false,
    ): Nothing = throw ProviderGatewayFailure(code, message, ambiguous)

    private class WebSession(
        val token: String,
        val companyId: Int,
        val organizationUnitId: String,
        val userId: String,
    )

    private class WebTemplate(
        val id: String,
        val invoiceType: Int,
        val inherited: Boolean,
    )

    private companion object {
        const val JSON = "application/json"
        const val CONNECTION_FAILED = "MISA_CONNECTION_FAILED"
        const val CONNECTION_MESSAGE = "MISA meInvoice cannot be reached"
        val TIMEOUT: Duration = Duration.ofSeconds(15)

        fun JsonNode.field(vararg names: String): JsonNode =
            names.firstNotNullOfOrNull { name -> get(name)?.takeUnless(JsonNode::isNull) } ?: NullNode.instance

        fun JsonNode.textValueOrNull(): String? = takeIf(JsonNode::isTextual)?.textValue()?.trim()?.ifEmpty { null }

        fun JsonNode.text(vararg names: String): String? =
            if (isObject) names.firstNotNullOfOrNull { name -> get(name)?.textValueOrNull() } else null

        /** Integer field, also when MISA sends it as a numeric string. */
        fun JsonNode.number(vararg names: String): Int? {
            if (!isObject) return null
            val value = field(*names)
            return when {
                value.isIntegralNumber && value.canConvertToInt() -> value.intValue()
                value.isNumber -> value.doubleValue().takeIf { it % 1.0 == 0.0 }?.toInt()
                value.isTextual -> value.textValue().trim().toIntOrNull()
                else -> null
            }
        }
    }
}
