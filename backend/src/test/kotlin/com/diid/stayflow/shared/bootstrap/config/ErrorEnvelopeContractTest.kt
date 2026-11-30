package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.agency.adapter.inbound.web.exception.AgencyExceptionHandler
import com.diid.stayflow.agency.domain.exception.AgencyFailure
import com.diid.stayflow.agency.domain.exception.AgencyFailureKind
import com.diid.stayflow.analytic.adapter.inbound.web.exception.AnalyticExceptionHandler
import com.diid.stayflow.analytic.application.result.AnalyticOperationException
import com.diid.stayflow.analytic.application.result.AnalyticOperationFailureKind
import com.diid.stayflow.authentication.adapter.inbound.web.exception.AuthenticationExceptionHandler
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.authentication.domain.exception.OtpCooldownException
import com.diid.stayflow.authorization.adapter.inbound.web.exception.AuthorizationExceptionHandler
import com.diid.stayflow.authorization.application.port.outbound.ActionVerificationFailure
import com.diid.stayflow.authorization.application.port.outbound.ActionVerificationFailureKind
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailure
import com.diid.stayflow.billing.adapter.inbound.web.exception.BillingExceptionHandler
import com.diid.stayflow.billing.application.result.BillingOperationException
import com.diid.stayflow.billing.application.result.BillingOperationFailureKind
import com.diid.stayflow.booking.adapter.inbound.web.exception.BookingExceptionHandler
import com.diid.stayflow.booking.adapter.inbound.web.exception.ReservationExceptionHandler
import com.diid.stayflow.booking.application.result.BookingOperationException
import com.diid.stayflow.booking.application.result.BookingOperationFailureKind
import com.diid.stayflow.booking.application.result.ReservationOperationException
import com.diid.stayflow.booking.application.result.ReservationOperationFailureKind
import com.diid.stayflow.communication.adapter.inbound.web.CommunicationExceptionHandler
import com.diid.stayflow.communication.application.result.CommunicationOperationException
import com.diid.stayflow.communication.application.result.CommunicationOperationFailureKind
import com.diid.stayflow.communication.domain.service.MessageMediaPolicy
import com.diid.stayflow.configuration.adapter.inbound.web.exception.ConfigurationExceptionHandler
import com.diid.stayflow.configuration.domain.exception.ConfigurationFailure
import com.diid.stayflow.configuration.domain.exception.ConfigurationFailureKind
import com.diid.stayflow.dataimport.adapter.inbound.web.exception.DataImportExceptionHandler
import com.diid.stayflow.dataimport.application.result.DataImportOperationException
import com.diid.stayflow.dataimport.application.result.DataImportOperationFailureKind
import com.diid.stayflow.einvoice.adapter.inbound.web.exception.EinvoiceExceptionHandler
import com.diid.stayflow.einvoice.application.result.EinvoiceOperationException
import com.diid.stayflow.einvoice.application.result.EinvoiceOperationFailureKind
import com.diid.stayflow.finance.adapter.inbound.web.exception.FinanceExceptionHandler
import com.diid.stayflow.finance.application.result.FinanceOperationException
import com.diid.stayflow.finance.application.result.FinanceOperationFailureKind
import com.diid.stayflow.guest.adapter.inbound.web.exception.GuestExceptionHandler
import com.diid.stayflow.guest.application.result.GuestOperationException
import com.diid.stayflow.guest.application.result.GuestOperationFailureKind
import com.diid.stayflow.inventory.adapter.inbound.web.exception.InventoryExceptionHandler
import com.diid.stayflow.inventory.application.result.InventoryOperationException
import com.diid.stayflow.inventory.application.result.InventoryOperationFailureKind
import com.diid.stayflow.notification.adapter.inbound.web.NotificationExceptionHandler
import com.diid.stayflow.notification.application.result.NotificationOperationException
import com.diid.stayflow.notification.application.result.NotificationOperationFailureKind
import com.diid.stayflow.pricing.adapter.inbound.web.exception.PricingExceptionHandler
import com.diid.stayflow.pricing.application.result.PricingOperationException
import com.diid.stayflow.pricing.application.result.PricingOperationFailureKind
import com.diid.stayflow.property.adapter.inbound.web.exception.PropertyExceptionHandler
import com.diid.stayflow.property.domain.exception.PropertyFailure
import com.diid.stayflow.property.domain.exception.PropertyFailureKind
import com.diid.stayflow.reporting.adapter.inbound.web.exception.ReportingExceptionHandler
import com.diid.stayflow.reporting.application.result.ReportingOperationException
import com.diid.stayflow.reporting.application.result.ReportingOperationFailureKind
import com.diid.stayflow.staff.adapter.inbound.web.exception.StaffExceptionHandler
import com.diid.stayflow.staff.domain.exception.StaffFailure
import com.diid.stayflow.staff.domain.exception.StaffFailureKind
import com.diid.stayflow.support.adapter.inbound.web.exception.SupportExceptionHandler
import com.diid.stayflow.support.domain.exception.SupportFailure
import com.diid.stayflow.support.domain.exception.SupportFailureKind
import com.diid.stayflow.support.domain.service.SupportMediaPolicy
import com.diid.stayflow.task.adapter.inbound.web.exception.TaskExceptionHandler
import com.diid.stayflow.task.application.result.TaskOperationException
import com.diid.stayflow.task.application.result.TaskOperationFailureKind
import com.fasterxml.jackson.core.JsonParser
import com.fasterxml.jackson.databind.JsonMappingException
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import org.apache.tomcat.util.http.fileupload.impl.FileSizeLimitExceededException
import org.apache.tomcat.util.http.fileupload.impl.SizeLimitExceededException
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.context.annotation.ClassPathScanningCandidateComponentProvider
import org.springframework.core.Ordered
import org.springframework.core.annotation.AnnotatedElementUtils
import org.springframework.core.annotation.OrderUtils
import org.springframework.core.type.filter.AnnotationTypeFilter
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ProblemDetail
import org.springframework.http.ResponseEntity
import org.springframework.http.converter.HttpMessageNotReadableException
import org.springframework.mock.http.MockHttpInputMessage
import org.springframework.mock.web.MockHttpServletRequest
import org.springframework.security.access.AccessDeniedException
import org.springframework.security.authentication.BadCredentialsException
import org.springframework.web.HttpMediaTypeNotAcceptableException
import org.springframework.web.HttpMediaTypeNotSupportedException
import org.springframework.web.HttpRequestMethodNotSupportedException
import org.springframework.web.bind.annotation.ControllerAdvice
import org.springframework.web.context.request.async.AsyncRequestNotUsableException
import org.springframework.web.multipart.MaxUploadSizeExceededException
import org.springframework.web.multipart.MultipartException
import org.springframework.web.server.ResponseStatusException
import org.springframework.web.servlet.NoHandlerFoundException
import org.springframework.web.servlet.resource.NoResourceFoundException
import java.time.Instant

/** Every context answers `{code, params?, message}` with its own handler and an unchanged HTTP status. */
class ErrorEnvelopeContractTest {
    private val json = jacksonObjectMapper()

    @Test fun `DTO handlers expose code message and params only when present`() {
        val nativeMoneyOpenParams: Map<String, Any> =
            mapOf(
                "inHouseCount" to 1,
                "awaitingBookingCount" to 1,
                "depositCount" to 0,
                "openBalanceCount" to 2,
                "openCashShiftCount" to 1,
                "debtCount" to 0,
            )
        val cases: List<Triple<ResponseEntity<*>, Int, Pair<String, Map<String, Any>?>>> =
            listOf(
                Triple(
                    TaskExceptionHandler().operation(TaskOperationException("TASK_CONFLICT", TaskOperationFailureKind.CONFLICT, "Busy")),
                    409,
                    "TASK_CONFLICT" to null,
                ),
                Triple(
                    FinanceExceptionHandler().operation(
                        FinanceOperationException(
                            "FINANCE_GROUP_OWNED",
                            FinanceOperationFailureKind.INVALID_INPUT,
                            "Owned",
                            mapOf("field" to "group"),
                        ),
                    ),
                    400,
                    "FINANCE_GROUP_OWNED" to mapOf("field" to "group"),
                ),
                Triple(
                    FinanceExceptionHandler().operation(
                        FinanceOperationException(
                            "FINANCE_GROUP_DIRECTION_MISMATCH",
                            FinanceOperationFailureKind.INVALID_INPUT,
                            "Direction",
                            mapOf("field" to "direction", "expected" to "OUT"),
                        ),
                    ),
                    400,
                    "FINANCE_GROUP_DIRECTION_MISMATCH" to mapOf("field" to "direction", "expected" to "OUT"),
                ),
                Triple(
                    BookingExceptionHandler().operation(
                        BookingOperationException(
                            "BOOKING_REFUND_DUE",
                            BookingOperationFailureKind.CONFLICT,
                            "Refund first",
                            mapOf("balance" to -500L),
                        ),
                    ),
                    409,
                    "BOOKING_REFUND_DUE" to mapOf("balance" to -500L),
                ),
                Triple(
                    ReservationExceptionHandler().operation(
                        ReservationOperationException(
                            "RESERVATION_BOOKING_OWNED",
                            ReservationOperationFailureKind.CONFLICT,
                            "Owned by a booking",
                        ),
                    ),
                    409,
                    "RESERVATION_BOOKING_OWNED" to null,
                ),
                Triple(
                    ReservationExceptionHandler().operation(
                        ReservationOperationException(
                            "RESERVATION_NATIVE_PMS_BOOKING_REQUIRED",
                            ReservationOperationFailureKind.CONFLICT,
                            "Create a booking",
                        ),
                    ),
                    409,
                    "RESERVATION_NATIVE_PMS_BOOKING_REQUIRED" to null,
                ),
                Triple(
                    PropertyExceptionHandler().property(
                        PropertyFailure(
                            "PROPERTY_PMS_NATIVE_MONEY_OPEN",
                            PropertyFailureKind.CONFLICT,
                            "Money held",
                            params = nativeMoneyOpenParams,
                        ),
                    ),
                    409,
                    "PROPERTY_PMS_NATIVE_MONEY_OPEN" to nativeMoneyOpenParams,
                ),
                Triple(
                    FinanceExceptionHandler().operation(
                        FinanceOperationException(
                            "FINANCE_SETTLE_EXCEEDS_BALANCE",
                            FinanceOperationFailureKind.CONFLICT,
                            "Exceeds",
                            mapOf("remaining" to 500L),
                        ),
                    ),
                    409,
                    "FINANCE_SETTLE_EXCEEDS_BALANCE" to mapOf("remaining" to 500L),
                ),
                Triple(
                    BillingExceptionHandler().operation(
                        BillingOperationException(
                            "BILLING_REFUND_EXCEEDS_OVERPAYMENT",
                            BillingOperationFailureKind.CONFLICT,
                            "Exceeds",
                            mapOf("overpayment" to 500L),
                        ),
                    ),
                    409,
                    "BILLING_REFUND_EXCEEDS_OVERPAYMENT" to mapOf("overpayment" to 500L),
                ),
                Triple(
                    BookingExceptionHandler().operation(
                        BookingOperationException(
                            "BOOKING_ROOM_NOT_AVAILABLE",
                            BookingOperationFailureKind.CONFLICT,
                            "Room is not available",
                            mapOf("roomId" to "room-1"),
                        ),
                    ),
                    409,
                    "BOOKING_ROOM_NOT_AVAILABLE" to mapOf("roomId" to "room-1"),
                ),
                Triple(
                    InventoryExceptionHandler().operation(
                        InventoryOperationException(
                            "INVENTORY_STOCK_NEGATIVE",
                            InventoryOperationFailureKind.CONFLICT,
                            "Short",
                            mapOf("stock" to 2),
                        ),
                    ),
                    409,
                    "INVENTORY_STOCK_NEGATIVE" to mapOf("stock" to 2),
                ),
                Triple(
                    EinvoiceExceptionHandler().operation(
                        EinvoiceOperationException(
                            "EINVOICE_PROVIDER_ERROR",
                            EinvoiceOperationFailureKind.PROVIDER_ERROR,
                            "Rejected",
                            mapOf("providerCode" to "MISA_HTTP_500"),
                        ),
                    ),
                    502,
                    "EINVOICE_PROVIDER_ERROR" to mapOf("providerCode" to "MISA_HTTP_500"),
                ),
                Triple(
                    EinvoiceExceptionHandler().operation(
                        EinvoiceOperationException(
                            "EINVOICE_INVALID_TAX_CODE",
                            EinvoiceOperationFailureKind.INVALID_INPUT,
                            "Bad MST",
                            mapOf("field" to "buyerTaxCode"),
                        ),
                    ),
                    400,
                    "EINVOICE_INVALID_TAX_CODE" to mapOf("field" to "buyerTaxCode"),
                ),
                Triple(
                    ReportingExceptionHandler().operation(
                        ReportingOperationException(
                            "REPORTING_INVALID_INPUT",
                            ReportingOperationFailureKind.INVALID_INPUT,
                            "Too long",
                            mapOf("field" to "to"),
                        ),
                    ),
                    400,
                    "REPORTING_INVALID_INPUT" to mapOf("field" to "to"),
                ),
                Triple(
                    DataImportExceptionHandler().operation(
                        DataImportOperationException(
                            "DATA_IMPORT_FILE_UNREADABLE",
                            DataImportOperationFailureKind.INVALID_INPUT,
                            "Not a spreadsheet",
                            mapOf("field" to "file"),
                        ),
                    ),
                    400,
                    "DATA_IMPORT_FILE_UNREADABLE" to mapOf("field" to "file"),
                ),
                Triple(
                    DataImportExceptionHandler().operation(
                        DataImportOperationException(
                            "DATA_IMPORT_FILE_TOO_LARGE",
                            DataImportOperationFailureKind.PAYLOAD_TOO_LARGE,
                            "Too large",
                        ),
                    ),
                    413,
                    "DATA_IMPORT_FILE_TOO_LARGE" to null,
                ),
                Triple(
                    AnalyticExceptionHandler().operation(
                        AnalyticOperationException("ANALYTIC_UNAVAILABLE", AnalyticOperationFailureKind.UNAVAILABLE, "Down"),
                    ),
                    503,
                    "ANALYTIC_UNAVAILABLE" to null,
                ),
                Triple(
                    ReservationExceptionHandler().operation(
                        ReservationOperationException(
                            "RESERVATION_EXPIRY_NOT_FUTURE",
                            ReservationOperationFailureKind.INVALID_INPUT,
                            "Expiry must be in the future",
                        ),
                    ),
                    400,
                    "RESERVATION_EXPIRY_NOT_FUTURE" to null,
                ),
                Triple(
                    GuestExceptionHandler().operation(
                        GuestOperationException(
                            "GUEST_DUPLICATE_IDENTITY",
                            GuestOperationFailureKind.CONFLICT,
                            "Conflicting identity",
                            mapOf("conflictField" to "fullName"),
                        ),
                    ),
                    409,
                    "GUEST_DUPLICATE_IDENTITY" to mapOf("conflictField" to "fullName"),
                ),
                Triple(
                    GuestExceptionHandler().operation(
                        GuestOperationException("GUEST_IDENTITY_PURGED", GuestOperationFailureKind.GONE, "Purged"),
                    ),
                    410,
                    "GUEST_IDENTITY_PURGED" to null,
                ),
                Triple(
                    PropertyExceptionHandler().property(
                        PropertyFailure(
                            "PROPERTY_PMS_ROOM_TYPE_MISSING",
                            PropertyFailureKind.CONFLICT,
                            "Missing",
                            params =
                                mapOf("type" to "DLX"),
                        ),
                    ),
                    409,
                    "PROPERTY_PMS_ROOM_TYPE_MISSING" to mapOf("type" to "DLX"),
                ),
                Triple(
                    PropertyExceptionHandler().property(PropertyFailure("PROPERTY_COOLDOWN", PropertyFailureKind.COOLDOWN, "Wait", 30)),
                    429,
                    "PROPERTY_COOLDOWN" to mapOf("retryAfterSeconds" to 30L),
                ),
                Triple(
                    StaffExceptionHandler().staff(
                        StaffFailure("STAFF_PASSWORD_LENGTH", StaffFailureKind.INVALID_INPUT, "Length", mapOf("min" to 12, "max" to 128)),
                    ),
                    400,
                    "STAFF_PASSWORD_LENGTH" to mapOf("min" to 12, "max" to 128),
                ),
                Triple(
                    StaffExceptionHandler().staff(
                        StaffFailure("STAFF_VERIFICATION_COOLDOWN", StaffFailureKind.COOLDOWN, "Wait", retryAfterSeconds = 40),
                    ),
                    429,
                    "STAFF_VERIFICATION_COOLDOWN" to mapOf("retryAfterSeconds" to 40L),
                ),
                Triple(
                    ConfigurationExceptionHandler().configuration(
                        ConfigurationFailure("CONFIGURATION_KEY_EXISTS", ConfigurationFailureKind.CONFLICT, "Exists"),
                    ),
                    409,
                    "CONFIGURATION_KEY_EXISTS" to null,
                ),
                Triple(
                    PricingExceptionHandler().operation(
                        PricingOperationException(
                            "PRICING_VOUCHER_MIN_SPEND",
                            PricingOperationFailureKind.CONFLICT,
                            "Below minimum",
                            mapOf("code" to "SUMMER", "minSpend" to 500_000L),
                        ),
                    ),
                    409,
                    "PRICING_VOUCHER_MIN_SPEND" to mapOf("code" to "SUMMER", "minSpend" to 500_000L),
                ),
                Triple(
                    AgencyExceptionHandler().failure(AgencyFailure("AGENCY_EMAIL_EXISTS", AgencyFailureKind.CONFLICT, "Exists")),
                    409,
                    "AGENCY_EMAIL_EXISTS" to null,
                ),
                Triple(
                    SupportExceptionHandler().failure(
                        SupportFailure("SUPPORT_TOO_MANY_ATTACHMENTS", SupportFailureKind.INVALID_INPUT, "Too many", mapOf("max" to 5)),
                    ),
                    400,
                    "SUPPORT_TOO_MANY_ATTACHMENTS" to mapOf("max" to 5),
                ),
                Triple(
                    AuthorizationExceptionHandler().failure(AuthorizationFailure("AUTHORIZATION_FORBIDDEN")),
                    403,
                    "AUTHORIZATION_FORBIDDEN" to null,
                ),
                Triple(
                    AuthorizationExceptionHandler().verification(
                        ActionVerificationFailure("ACTION_VERIFICATION_COOLDOWN", ActionVerificationFailureKind.COOLDOWN, 45),
                    ),
                    429,
                    "ACTION_VERIFICATION_COOLDOWN" to mapOf("retryAfterSeconds" to 45L),
                ),
                Triple(
                    AuthenticationExceptionHandler().cooldown(OtpCooldownException(Instant.parse("2026-09-24T00:01:00Z"), 60)),
                    429,
                    "OTP_COOLDOWN" to mapOf("retryAfterSeconds" to 60L),
                ),
                Triple(
                    AuthenticationExceptionHandler().authentication(IdentityAuthenticationException("INVALID_PASSWORD")),
                    400,
                    "INVALID_PASSWORD" to mapOf("min" to 6, "max" to 128),
                ),
                Triple(
                    AuthenticationExceptionHandler().authentication(IdentityAuthenticationException()),
                    401,
                    "AUTHENTICATION_FAILED" to null,
                ),
                Triple(
                    AuthenticationExceptionHandler().authentication(
                        IdentityAuthenticationException(IdentityAuthenticationException.STAY_ENDED),
                    ),
                    401,
                    "AUTHENTICATION_STAY_ENDED" to null,
                ),
            )
        for ((response, status, expected) in cases) {
            val body = json.valueToTree<JsonNode>(response.body)
            val (code, params) = expected
            assertEquals(status, response.statusCode.value(), code)
            assertEquals(code, body["code"].asText())
            assertFalse(body["message"].asText().isBlank(), "$code must carry an English fallback message")
            if (params == null) {
                assertFalse(body.has("params"), "$code must omit empty params")
            } else {
                assertEquals(json.valueToTree<JsonNode>(params), body["params"], code)
                assertTrue(body["params"].fields().asSequence().all { it.value.isValueNode }, "$code params must be flat scalars")
            }
        }
    }

    @Test fun `cooldowns send Retry-After next to params retryAfterSeconds`() {
        val response =
            StaffExceptionHandler().staff(
                StaffFailure("STAFF_VERIFICATION_COOLDOWN", StaffFailureKind.COOLDOWN, "Wait", retryAfterSeconds = 40),
            )
        assertEquals("40", response.headers.getFirst(HttpHeaders.RETRY_AFTER))
    }

    @Test fun `the bootstrap fallback answers failures no context owns with a generic code and the real status`() {
        val fallback = ApiFallbackExceptionHandler()
        val request = MockHttpServletRequest("GET", "/api/booking/unknown")
        val cases: List<Triple<ResponseEntity<*>, Int, String>> =
            listOf(
                Triple(
                    fallback.notFound(NoResourceFoundException(HttpMethod.GET, "/api/booking/unknown", "/api/booking/unknown")),
                    404,
                    "NOT_FOUND",
                ),
                Triple(fallback.notFound(NoHandlerFoundException("GET", "/api/booking/unknown", HttpHeaders())), 404, "NOT_FOUND"),
                Triple(
                    fallback.methodNotAllowed(HttpRequestMethodNotSupportedException("PUT", listOf("GET", "POST"))),
                    405,
                    "METHOD_NOT_ALLOWED",
                ),
                Triple(
                    fallback.notAcceptable(HttpMediaTypeNotAcceptableException(listOf(MediaType.APPLICATION_JSON))),
                    406,
                    "NOT_ACCEPTABLE",
                ),
                Triple(
                    fallback.unsupportedMediaType(
                        HttpMediaTypeNotSupportedException(MediaType.TEXT_PLAIN, listOf(MediaType.APPLICATION_JSON)),
                    ),
                    415,
                    "UNSUPPORTED_MEDIA_TYPE",
                ),
                Triple(fallback.unexpected(IllegalStateException("secret guest passport 0123"), request), 500, "INTERNAL_ERROR"),
            )
        for ((response, status, code) in cases) {
            val body = json.valueToTree<JsonNode>(response.body)
            assertEquals(status, response.statusCode.value(), code)
            assertEquals(MediaType.APPLICATION_JSON, response.headers.contentType, code)
            assertEquals(code, body["code"].asText())
            assertFalse(body["message"].asText().isBlank(), "$code must carry an English fallback message")
            assertFalse(body.has("params"), "$code must omit empty params")
            assertFalse(body.toString().contains("passport"), "$code must not leak the exception message")
        }
        val headers = cases.associate { it.third to it.first.headers }
        assertEquals(setOf(HttpMethod.GET, HttpMethod.POST), headers.getValue("METHOD_NOT_ALLOWED").allow)
        assertEquals(listOf(MediaType.APPLICATION_JSON), headers.getValue("UNSUPPORTED_MEDIA_TYPE").accept)
    }

    @Test fun `the bootstrap fallback answers an oversized upload with the limit Tomcat enforced`() {
        val fallback = ApiFallbackExceptionHandler()
        val request = MockHttpServletRequest("POST", "/api/booking/upload")
        val cases =
            listOf(
                MaxUploadSizeExceededException(-1, IllegalStateException(FileSizeLimitExceededException("file", 2048, 1024))) to 1024L,
                MaxUploadSizeExceededException(-1, IllegalStateException(SizeLimitExceededException("request", 8192, 4096))) to 4096L,
                MaxUploadSizeExceededException(512) to 512L,
                MaxUploadSizeExceededException(-1) to null,
                // Spring's wrapper while it reads a non-file part of an oversized body.
                MultipartException("Could not access multipart servlet request", tomcatFileTooLarge()) to 1024L,
            )
        for ((failure, maxBytes) in cases) {
            val response = fallback.multipart(failure, request)
            val body = json.valueToTree<JsonNode>(response.body)
            assertEquals(413, response.statusCode.value())
            assertEquals(MediaType.APPLICATION_JSON, response.headers.contentType)
            assertEquals("PAYLOAD_TOO_LARGE", body["code"].asText())
            assertFalse(body["message"].asText().isBlank())
            if (maxBytes == null) {
                assertFalse(body.has("params"), "an unknown limit must omit params")
            } else {
                assertEquals(maxBytes, body["params"]["maxBytes"].asLong())
            }
        }
        val malformed = fallback.multipart(MultipartException("Failed to parse multipart servlet request"), request)
        assertEquals(500, malformed.statusCode.value())
        assertEquals("INTERNAL_ERROR", json.valueToTree<JsonNode>(malformed.body)["code"].asText())
    }

    @Test fun `every upload over a size limit is 413 with the owning context's media code`() {
        val overServerLimit =
            listOf(MaxUploadSizeExceededException(-1, tomcatFileTooLarge()), MultipartException("Parts", tomcatFileTooLarge()))
        val dtoCases: List<Triple<ResponseEntity<*>, String, Map<String, Any>?>> =
            overServerLimit.flatMap { failure ->
                listOf(
                    Triple(TaskExceptionHandler().multipart(failure), "TASK_MEDIA_TOO_LARGE", null),
                    Triple(
                        SupportExceptionHandler().multipart(failure),
                        "SUPPORT_MEDIA_TOO_LARGE",
                        mapOf("maxBytes" to SupportMediaPolicy.MAX_BYTES),
                    ),
                )
            } +
                listOf(
                    Triple(
                        TaskExceptionHandler().operation(
                            TaskOperationException(
                                "TASK_MEDIA_TOO_LARGE",
                                TaskOperationFailureKind.PAYLOAD_TOO_LARGE,
                                "Too large",
                                mapOf("maxBytes" to 10_485_760L),
                            ),
                        ),
                        "TASK_MEDIA_TOO_LARGE",
                        mapOf("maxBytes" to 10_485_760L),
                    ),
                    Triple(
                        SupportExceptionHandler().failure(
                            SupportFailure(
                                "SUPPORT_MEDIA_TOO_LARGE",
                                SupportFailureKind.PAYLOAD_TOO_LARGE,
                                "Too large",
                                mapOf("maxBytes" to SupportMediaPolicy.MAX_BYTES),
                            ),
                        ),
                        "SUPPORT_MEDIA_TOO_LARGE",
                        mapOf("maxBytes" to SupportMediaPolicy.MAX_BYTES),
                    ),
                )
        for ((response, code, params) in dtoCases) {
            val body = json.valueToTree<JsonNode>(response.body)
            assertEquals(413, response.statusCode.value(), code)
            assertEquals(code, body["code"].asText())
            assertEquals(params?.let { json.valueToTree<JsonNode>(it) }, body["params"], code)
        }
        val communicationParams = mapOf("maxBytes" to MessageMediaPolicy.MAX_ATTACHMENT_BYTES)
        val problems =
            overServerLimit.map { CommunicationExceptionHandler().multipart(it) } +
                CommunicationExceptionHandler().handle(
                    CommunicationOperationException(
                        "COMMUNICATION_MEDIA_TOO_LARGE",
                        CommunicationOperationFailureKind.PAYLOAD_TOO_LARGE,
                        "Too large",
                        communicationParams,
                    ),
                )
        for (response in problems) {
            assertEquals(413, response.statusCode.value())
            assertEquals("COMMUNICATION_MEDIA_TOO_LARGE", response.body!!.properties!!["code"])
            assertEquals(communicationParams, response.body!!.properties!!["params"])
        }
    }

    @Test fun `a malformed multipart body that is not too large is the context's invalid input`() {
        val malformed = MultipartException("Failed to parse multipart servlet request", IllegalStateException("Stream ended unexpectedly"))
        assertEquals(400, TaskExceptionHandler().multipart(malformed).statusCode.value())
        assertEquals("TASK_INVALID_INPUT", TaskExceptionHandler().multipart(malformed).body!!.code)
        assertEquals(400, SupportExceptionHandler().multipart(malformed).statusCode.value())
        assertEquals("SUPPORT_INVALID_INPUT", SupportExceptionHandler().multipart(malformed).body!!.code)
        val problem = CommunicationExceptionHandler().multipart(malformed)
        assertEquals(400, problem.statusCode.value())
        assertEquals("COMMUNICATION_INVALID_INPUT", problem.body!!.properties!!["code"])
    }

    /** What Tomcat records when one part exceeds `max-file-size`, wrapped as `Request.getPart` rethrows it. */
    private fun tomcatFileTooLarge() = IllegalStateException(FileSizeLimitExceededException("file", 2048, 1024))

    @Test fun `the bootstrap fallback leaves framework security and status-annotated failures to Spring`() {
        val fallback = ApiFallbackExceptionHandler()
        val request = MockHttpServletRequest("GET", "/api/booking/unknown")
        val kept =
            listOf(
                ResponseStatusException(HttpStatus.CONFLICT),
                AccessDeniedException("Denied"),
                BadCredentialsException("Bad"),
                AsyncRequestNotUsableException("Client gone"),
            )
        for (failure in kept) {
            assertSame(failure, assertThrows(Exception::class.java) { fallback.unexpected(failure, request) })
        }
    }

    @Test fun `every context advice is scoped and ordered ahead of the single unscoped fallback`() {
        val scanner = ClassPathScanningCandidateComponentProvider(false)
        scanner.addIncludeFilter(AnnotationTypeFilter(ControllerAdvice::class.java))
        val advices =
            scanner
                .findCandidateComponents("com.diid.stayflow")
                .map { Class.forName(it.beanClassName) }
        assertTrue(advices.size > 20, "the scan must find the context advices")
        for (advice in advices.filter { it != ApiFallbackExceptionHandler::class.java }) {
            val scope = AnnotatedElementUtils.findMergedAnnotation(advice, ControllerAdvice::class.java)!!
            assertTrue(
                scope.basePackages.isNotEmpty() || scope.assignableTypes.isNotEmpty() || scope.annotations.isNotEmpty(),
                "${advice.simpleName} must be scoped to its own controllers",
            )
            assertEquals(Ordered.LOWEST_PRECEDENCE - 1, OrderUtils.getOrder(advice), "${advice.simpleName} must run before the fallback")
        }
        assertEquals(Ordered.LOWEST_PRECEDENCE, OrderUtils.getOrder(ApiFallbackExceptionHandler::class.java))
    }

    @Test fun `malformed bodies name the rejected field under the context invalid-input code`() {
        val malformed = unreadable("language")
        val cases =
            listOf(
                TaskExceptionHandler().malformed(malformed) to "TASK_INVALID_INPUT",
                AnalyticExceptionHandler().malformed(malformed) to "ANALYTIC_INVALID_INPUT",
                FinanceExceptionHandler().malformed(malformed) to "FINANCE_INVALID_INPUT",
                BillingExceptionHandler().malformed(malformed) to "BILLING_INVALID_INPUT",
                BookingExceptionHandler().malformed(malformed) to "BOOKING_INVALID_INPUT",
                InventoryExceptionHandler().malformed(malformed) to "INVENTORY_INVALID_INPUT",
                EinvoiceExceptionHandler().malformed(malformed) to "EINVOICE_INVALID_INPUT",
                ReportingExceptionHandler().malformed(malformed) to "REPORTING_INVALID_INPUT",
                DataImportExceptionHandler().malformed(malformed) to "DATA_IMPORT_INVALID_INPUT",
                ReservationExceptionHandler().malformed(malformed) to "RESERVATION_INVALID_INPUT",
                GuestExceptionHandler().malformed(malformed) to "GUEST_INVALID_INPUT",
                PropertyExceptionHandler().invalid(malformed) to "PROPERTY_INVALID_INPUT",
                StaffExceptionHandler().invalid(malformed) to "STAFF_INVALID_INPUT",
                ConfigurationExceptionHandler().invalid(malformed) to "CONFIGURATION_INVALID_INPUT",
                PricingExceptionHandler().invalid(malformed) to "PRICING_INVALID_INPUT",
                AgencyExceptionHandler().invalid(malformed) to "AGENCY_INVALID_INPUT",
                SupportExceptionHandler().invalid(malformed) to "SUPPORT_INVALID_INPUT",
                AuthorizationExceptionHandler().invalid(malformed) to "INVALID_INPUT",
                AuthenticationExceptionHandler().invalid(malformed) to "INVALID_INPUT",
            )
        for ((response, code) in cases) {
            val body = json.valueToTree<JsonNode>(response.body)
            assertEquals(400, response.statusCode.value(), code)
            assertEquals(code, body["code"].asText())
            assertEquals("language", body["params"]["field"].asText(), code)
        }
    }

    @Test fun `problem detail handlers keep detail and add code message and params`() {
        val cases: List<Triple<ResponseEntity<ProblemDetail>, Int, Pair<String, Map<String, Any>?>>> =
            listOf(
                Triple(
                    CommunicationExceptionHandler().handle(
                        CommunicationOperationException(
                            "COMMUNICATION_MESSAGE_TOO_LONG",
                            CommunicationOperationFailureKind.INVALID_INPUT,
                            "Message is too long",
                            mapOf("max" to 10000),
                        ),
                    ),
                    400,
                    "COMMUNICATION_MESSAGE_TOO_LONG" to mapOf("max" to 10000),
                ),
                Triple(
                    CommunicationExceptionHandler().multipart(MaxUploadSizeExceededException(-1)),
                    413,
                    "COMMUNICATION_MEDIA_TOO_LARGE" to mapOf("maxBytes" to MessageMediaPolicy.MAX_ATTACHMENT_BYTES),
                ),
                Triple(
                    CommunicationExceptionHandler().malformed(unreadable("body")),
                    400,
                    "COMMUNICATION_INVALID_INPUT" to mapOf("field" to "body"),
                ),
                Triple(
                    NotificationExceptionHandler().handle(
                        NotificationOperationException("PUSH_CONFLICT", NotificationOperationFailureKind.CONFLICT, "Intent conflict"),
                    ),
                    409,
                    "PUSH_CONFLICT" to null,
                ),
                Triple(
                    NotificationExceptionHandler().malformed(unreadable("language")),
                    400,
                    "NOTIFICATION_INVALID_INPUT" to mapOf("field" to "language"),
                ),
            )
        for ((response, status, expected) in cases) {
            val problem = response.body!!
            val (code, params) = expected
            assertEquals(status, response.statusCode.value(), code)
            assertEquals(status, problem.status)
            assertEquals(code, problem.properties!!["code"])
            assertEquals(problem.detail, problem.properties!!["message"])
            assertEquals(params, problem.properties!!["params"], code)
        }
    }

    private fun unreadable(field: String) =
        HttpMessageNotReadableException(
            "Unreadable",
            JsonMappingException.wrapWithPath(JsonMappingException.from(null as JsonParser?, "Invalid value"), Any(), field),
            MockHttpInputMessage(ByteArray(0)),
        )
}
