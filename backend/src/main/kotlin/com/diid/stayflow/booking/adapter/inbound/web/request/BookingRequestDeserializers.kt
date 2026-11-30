package com.diid.stayflow.booking.adapter.inbound.web.request

import com.diid.stayflow.booking.application.command.BookerInput
import com.diid.stayflow.booking.application.command.BookingRoomInput
import com.diid.stayflow.booking.application.command.BookingRoomPatch
import com.diid.stayflow.booking.application.command.CheckInPersonInput
import com.diid.stayflow.booking.application.command.CheckoutChargeLineInput
import com.diid.stayflow.booking.application.command.FieldPatch
import com.diid.stayflow.booking.application.command.WalkInAllocation
import com.diid.stayflow.booking.domain.exception.BookingInvalidInputReason
import com.diid.stayflow.booking.domain.exception.invalid
import com.diid.stayflow.booking.domain.exception.invalidField
import com.fasterxml.jackson.core.JsonParser
import com.fasterxml.jackson.databind.DeserializationContext
import com.fasterxml.jackson.databind.JsonDeserializer
import com.fasterxml.jackson.databind.JsonNode
import java.time.Instant
import java.time.OffsetDateTime
import java.time.format.DateTimeParseException

/**
 * Strict decoding at the HTTP edge: unknown fields, wrong JSON types, fractions and bad instants name their field
 * (nested ones as `booker.phone` or `rooms[1].roomId`).
 */
private class StrictBookingInput(
    private val body: JsonNode,
    private val prefix: String,
    allowed: Set<String>,
) {
    init {
        if (!body.isObject) {
            if (prefix.isEmpty()) invalid("Request body must be an object")
            invalidField(prefix.removeSuffix("."), "${prefix.removeSuffix(".")} must be an object")
        }
        body
            .fieldNames()
            .asSequence()
            .firstOrNull { it !in allowed }
            ?.let { invalidField(prefix + it, "Unknown field $it") }
    }

    fun has(name: String) = body.has(name)

    fun optionalText(name: String): String? {
        val node = value(name) ?: return null
        if (!node.isTextual) invalidField(prefix + name, "$name must be a string")
        return node.textValue()
    }

    /** Whole numbers only: `1.5`, `"10"` and values beyond 64 bits are rejected. */
    fun optionalLong(name: String): Long? {
        val node = value(name) ?: return null
        if (!node.isIntegralNumber || !node.canConvertToLong()) invalidField(prefix + name, "$name must be a whole number")
        return node.longValue()
    }

    fun optionalBoolean(name: String): Boolean? {
        val node = value(name) ?: return null
        if (!node.isBoolean) invalidField(prefix + name, "$name must be a boolean")
        return node.booleanValue()
    }

    /** ISO-8601 with an offset, e.g. `2026-10-01T14:00:00+07:00` or `...Z`. */
    fun optionalInstant(name: String): Instant? {
        val node = value(name) ?: return null
        if (!node.isTextual) {
            invalidField(prefix + name, "$name must be a string", BookingInvalidInputReason.INVALID_DATE_TIME_FORMAT)
        }
        val text = node.textValue()
        return try {
            OffsetDateTime.parse(text).toInstant()
        } catch (failure: DateTimeParseException) {
            invalidField(prefix + name, "$name must be an ISO-8601 instant with offset", BookingInvalidInputReason.INVALID_DATE_TIME_FORMAT)
        }
    }

    fun optionalObject(
        name: String,
        allowed: Set<String>,
    ): StrictBookingInput? = value(name)?.let { StrictBookingInput(it, "$prefix$name.", allowed) }

    fun optionalArray(
        name: String,
        allowed: Set<String>,
    ): List<StrictBookingInput>? {
        val node = value(name) ?: return null
        if (!node.isArray) invalidField(prefix + name, "$name must be an array")
        return node.mapIndexed { index, item -> StrictBookingInput(item, "$prefix$name[$index].", allowed) }
    }

    private fun value(name: String) = body[name]?.takeUnless { it.isNull }

    companion object {
        fun read(
            parser: JsonParser,
            allowed: Set<String>,
        ) = StrictBookingInput(parser.codec.readTree<JsonNode>(parser) ?: invalid("Request body must be an object"), "", allowed)
    }
}

private val BOOKER = setOf("fullName", "phone", "email")

private fun StrictBookingInput.booker() =
    optionalObject("booker", BOOKER)?.let { BookerInput(it.optionalText("fullName"), it.optionalText("phone"), it.optionalText("email")) }

class CreateBookingRequestDeserializer : JsonDeserializer<CreateBookingRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): CreateBookingRequest {
        val input =
            StrictBookingInput.read(
                parser,
                setOf(
                    "bookerGuestId",
                    "booker",
                    "checkIn",
                    "checkOut",
                    "source",
                    "rooms",
                    "voucherCode",
                    "status",
                    "note",
                    "bookingForOther",
                    "stayingGuestId",
                    "stayingGuest",
                ),
            )
        return CreateBookingRequest(
            input.optionalText("bookerGuestId"),
            input.booker(),
            input.optionalInstant("checkIn"),
            input.optionalInstant("checkOut"),
            input.optionalText("source"),
            input.optionalArray("rooms", setOf("roomTypeId", "roomId", "ratePlan"))?.map {
                BookingRoomInput(it.optionalText("roomTypeId"), it.optionalText("roomId"), it.optionalText("ratePlan"))
            },
            input.optionalText("voucherCode"),
            input.optionalText("status"),
            input.optionalText("note"),
            input.optionalBoolean("bookingForOther") ?: false,
            input.optionalText("stayingGuestId"),
            input.optionalObject("stayingGuest", BOOKER)?.let {
                BookerInput(it.optionalText("fullName"), it.optionalText("phone"), it.optionalText("email"))
            },
        )
    }
}

class WalkInBookingRequestDeserializer : JsonDeserializer<WalkInBookingRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): WalkInBookingRequest {
        val input = StrictBookingInput.read(parser, setOf("bookerGuestId", "booker", "checkOut", "rooms", "note", "ratePlan"))
        return WalkInBookingRequest(
            input.optionalText("bookerGuestId"),
            input.booker(),
            input.optionalInstant("checkOut"),
            input.optionalArray("rooms", setOf("roomId"))?.map { it.optionalText("roomId") },
            input.optionalText("note"),
            input.optionalText("ratePlan"),
        )
    }
}

class UpdateBookingRequestDeserializer : JsonDeserializer<UpdateBookingRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): UpdateBookingRequest {
        val input =
            StrictBookingInput.read(
                parser,
                setOf(
                    "version",
                    "checkIn",
                    "checkOut",
                    "source",
                    "note",
                    "voucherCode",
                    "rooms",
                    "bookerGuestId",
                    "booker",
                    "bookingForOther",
                    "stayingGuestId",
                    "stayingGuest",
                    "confirmationToken",
                ),
            )
        return UpdateBookingRequest(
            input.optionalLong("version"),
            input.optionalInstant("checkIn"),
            input.optionalInstant("checkOut"),
            input.optionalText("source"),
            if (input.has("note")) FieldPatch(input.optionalText("note")) else null,
            if (input.has("voucherCode")) FieldPatch(input.optionalText("voucherCode")) else null,
            input.optionalArray("rooms", setOf("bookingRoomId", "roomTypeId", "roomId", "ratePlan"))?.map {
                BookingRoomPatch(
                    it.optionalText("bookingRoomId"),
                    it.optionalText("roomTypeId"),
                    it.optionalText("roomId"),
                    it.optionalText("ratePlan"),
                )
            },
            input.optionalText("bookerGuestId"),
            input.booker(),
            input.optionalBoolean("bookingForOther"),
            input.optionalText("stayingGuestId"),
            input.optionalObject("stayingGuest", BOOKER)?.let {
                BookerInput(it.optionalText("fullName"), it.optionalText("phone"), it.optionalText("email"))
            },
            input.optionalText("confirmationToken"),
        )
    }
}

class CancelBookingRequestDeserializer : JsonDeserializer<CancelBookingRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): CancelBookingRequest = CancelBookingRequest(StrictBookingInput.read(parser, setOf("reason")).optionalText("reason"))
}

private val PERSON =
    setOf(
        "identityId",
        "fullName",
        "dateOfBirth",
        "gender",
        "nationality",
        "documentType",
        "documentNumber",
        "phone",
        "email",
        "address",
        "ageGroup",
        "stayPurpose",
        "stayPurposeDetail",
    )

/** A booking room check-in may also name the booking's own guest profile; a desk walk-in has no booking to name one. */
private val BOOKED_PERSON = PERSON + "guestId"

class CheckInRoomRequestDeserializer : JsonDeserializer<CheckInRoomRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): CheckInRoomRequest {
        val input =
            StrictBookingInput.read(
                parser,
                setOf("roomId", "people", "checkinGroupCode", "applyEarlySurcharge", "paymentMode", "processCaseId"),
            )
        return CheckInRoomRequest(
            input.optionalText("roomId"),
            input.people(BOOKED_PERSON),
            input.optionalText("checkinGroupCode"),
            input.optionalBoolean("applyEarlySurcharge"),
            input.optionalText("paymentMode"),
            input.optionalText("processCaseId"),
        )
    }
}

private fun StrictBookingInput.chargeLines() =
    optionalArray("lines", setOf("description", "quantity", "unitAmount", "vat", "bookingRoomId"))?.map {
        CheckoutChargeLineInput(
            it.optionalText("description"),
            it.optionalLong("quantity"),
            it.optionalLong("unitAmount"),
            it.optionalText("vat"),
            it.optionalText("bookingRoomId"),
        )
    }

class RecordCheckoutChargesRequestDeserializer : JsonDeserializer<RecordCheckoutChargesRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): RecordCheckoutChargesRequest {
        val input = StrictBookingInput.read(parser, setOf("lines", "applyLateSurcharge", "confirmEarlyDeparture"))
        return RecordCheckoutChargesRequest(
            input.chargeLines(),
            input.optionalBoolean("applyLateSurcharge"),
            input.optionalBoolean("confirmEarlyDeparture"),
        )
    }
}

class CheckOutRoomRequestDeserializer : JsonDeserializer<CheckOutRoomRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): CheckOutRoomRequest {
        val input = StrictBookingInput.read(parser, setOf("confirmEarlyDeparture", "applyLateSurcharge", "lines"))
        return CheckOutRoomRequest(
            input.optionalBoolean("confirmEarlyDeparture"),
            input.optionalBoolean("applyLateSurcharge"),
            input.chargeLines(),
        )
    }
}

class ReturnCheckoutKeyRequestDeserializer : JsonDeserializer<ReturnCheckoutKeyRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): ReturnCheckoutKeyRequest {
        val input = StrictBookingInput.read(parser, setOf("confirmEarlyDeparture", "applyLateSurcharge"))
        return ReturnCheckoutKeyRequest(input.optionalBoolean("confirmEarlyDeparture"), input.optionalBoolean("applyLateSurcharge"))
    }
}

class ReverseCheckInRequestDeserializer : JsonDeserializer<ReverseCheckInRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): ReverseCheckInRequest {
        val input = StrictBookingInput.read(parser, setOf("roomStatus"))
        return ReverseCheckInRequest(input.optionalText("roomStatus"))
    }
}

class MoveRoomRequestDeserializer : JsonDeserializer<MoveRoomRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): MoveRoomRequest {
        val input = StrictBookingInput.read(parser, setOf("roomId", "reason", "rerate"))
        return MoveRoomRequest(input.optionalText("roomId"), input.optionalText("reason"), input.optionalBoolean("rerate"))
    }
}

class ReceiveWalkInRequestDeserializer : JsonDeserializer<ReceiveWalkInRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): ReceiveWalkInRequest {
        val input =
            StrictBookingInput.read(
                parser,
                setOf(
                    "bookerGuestId",
                    "booker",
                    "checkOut",
                    "note",
                    "ratePlan",
                    "checkinGroupCode",
                    "rooms",
                    "applyEarlySurcharge",
                    "bookerIdentityId",
                    "paymentMode",
                    "processCaseId",
                ),
            )
        val allocations =
            input.optionalArray("rooms", setOf("roomId", "people"))?.map { room ->
                WalkInAllocation(
                    room.optionalText("roomId"),
                    room.optionalArray("people", setOf("identityId"))?.map { it.optionalText("identityId") },
                )
            }
        return ReceiveWalkInRequest(
            WalkInBookingRequest(
                input.optionalText("bookerGuestId"),
                input.booker(),
                input.optionalInstant("checkOut"),
                null,
                input.optionalText("note"),
                input.optionalText("ratePlan"),
            ),
            input.optionalText("checkinGroupCode"),
            allocations,
            input.optionalBoolean("applyEarlySurcharge"),
            input.optionalText("bookerIdentityId"),
            input.optionalText("paymentMode"),
            input.optionalText("processCaseId"),
        )
    }
}

private fun StrictBookingInput.people(allowed: Set<String> = PERSON): List<CheckInPersonInput>? =
    optionalArray("people", allowed)?.map {
        CheckInPersonInput(
            it.optionalText("identityId"),
            it.optionalText("fullName"),
            it.optionalText("dateOfBirth"),
            it.optionalText("gender"),
            it.optionalText("nationality"),
            it.optionalText("documentType"),
            it.optionalText("documentNumber"),
            it.optionalText("phone"),
            it.optionalText("email"),
            it.optionalText("address"),
            it.optionalText("ageGroup"),
            it.optionalText("stayPurpose"),
            it.optionalText("stayPurposeDetail"),
            it.optionalText("guestId"),
        )
    }

class ReceiveReservationRequestDeserializer : JsonDeserializer<ReceiveReservationRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): ReceiveReservationRequest {
        val input =
            StrictBookingInput.read(
                parser,
                setOf("roomId", "checkOut", "ratePlan", "people", "checkinGroupCode", "sharedFolioId", "applyEarlySurcharge"),
            )
        return ReceiveReservationRequest(
            input.optionalText("roomId") ?: invalidField("roomId", "roomId is required"),
            input.optionalInstant("checkOut")
                ?: invalidField("checkOut", "checkOut is required", BookingInvalidInputReason.CHECK_OUT_REQUIRED),
            input.optionalText("ratePlan"),
            input.people() ?: invalidField("people", "people is required"),
            input.optionalText("checkinGroupCode"),
            input.optionalText("sharedFolioId"),
            input.optionalBoolean("applyEarlySurcharge"),
        )
    }
}

class CheckoutReservationRequestDeserializer : JsonDeserializer<CheckoutReservationRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): CheckoutReservationRequest {
        val input =
            StrictBookingInput.read(
                parser,
                setOf(
                    "keyReturned",
                    "applyLateSurcharge",
                    "confirmEarlyDeparture",
                    "extras",
                    "reviewNote",
                    "expectedReviewVersion",
                ),
            )
        return CheckoutReservationRequest(
            input.optionalBoolean("keyReturned") ?: false,
            input.optionalBoolean("applyLateSurcharge"),
            input.optionalBoolean("confirmEarlyDeparture"),
            input.optionalArray("extras", setOf("description", "quantity", "unitAmount", "vat"))?.map {
                CheckoutChargeLineInput(
                    it.optionalText("description"),
                    it.optionalLong("quantity"),
                    it.optionalLong("unitAmount"),
                    it.optionalText("vat"),
                )
            },
            input.optionalText("reviewNote"),
            input.optionalLong("expectedReviewVersion"),
        )
    }
}

class ExtendManagedReservationRequestDeserializer : JsonDeserializer<ExtendManagedReservationRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): ExtendManagedReservationRequest {
        val input = StrictBookingInput.read(parser, setOf("checkOut"))
        return ExtendManagedReservationRequest(
            input.optionalInstant("checkOut")
                ?: invalidField("checkOut", "checkOut is required", BookingInvalidInputReason.CHECK_OUT_REQUIRED),
        )
    }
}

class MoveManagedReservationRequestDeserializer : JsonDeserializer<MoveManagedReservationRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): MoveManagedReservationRequest {
        val input = StrictBookingInput.read(parser, setOf("roomId", "reason", "rerate"))
        return MoveManagedReservationRequest(
            input.optionalText("roomId") ?: invalidField("roomId", "roomId is required"),
            input.optionalText("reason") ?: invalidField("reason", "reason is required"),
            input.optionalBoolean("rerate") ?: false,
        )
    }
}
