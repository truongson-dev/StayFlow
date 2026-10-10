package com.diid.stayflow.guest.adapter.inbound.web.request

import com.diid.stayflow.guest.application.command.CorrectGuestIdentityCommand
import com.diid.stayflow.guest.application.command.CreateCheckinGroupCommand
import com.diid.stayflow.guest.application.command.CreateGuestCommand
import com.diid.stayflow.guest.application.command.PatchValue
import com.diid.stayflow.guest.application.command.PersonInput
import com.diid.stayflow.guest.application.command.UpdateGuestCommand
import com.diid.stayflow.guest.application.result.GuestOperationException
import com.diid.stayflow.guest.application.result.GuestOperationFailureKind
import com.fasterxml.jackson.databind.JsonNode
import java.time.LocalDate
import java.time.format.DateTimeParseException

/**
 * Strict JSON decoding at the HTTP edge: only whitelisted keys are accepted (unknown keys such as `note` or
 * `stay_purpose` in a person are rejected), and every rejection names its field path.
 */
class GuestRequestReader {
    fun optionalDate(
        value: String?,
        field: String,
    ): LocalDate? =
        value?.let {
            try {
                LocalDate.parse(it)
            } catch (_: DateTimeParseException) {
                throw GuestOperationException(
                    "GUEST_INVALID_INPUT",
                    GuestOperationFailureKind.INVALID_INPUT,
                    "must be an ISO date",
                    mapOf("field" to field),
                )
            }
        }

    fun checkinHandoff(
        accommodationId: String,
        body: JsonNode?,
    ): com.diid.stayflow.guest.application.command.SendCheckinHandoffCommand {
        val input = StrictGuestInput(body, "", setOf("code"))
        return com.diid.stayflow.guest.application.command
            .SendCheckinHandoffCommand(accommodationId, input.text("code"))
    }

    fun createGuest(
        accommodationId: String,
        body: JsonNode?,
    ): CreateGuestCommand {
        val input = StrictGuestInput(body, "", PROFILE_FIELDS)
        return CreateGuestCommand(
            accommodationId,
            input.text("fullName"),
            input.text("phone"),
            input.text("email"),
            input.text("nationality"),
            input.text("source"),
            input.strings("tags"),
            input.text("note"),
        )
    }

    fun updateGuest(
        accommodationId: String,
        guestId: String,
        body: JsonNode?,
    ): UpdateGuestCommand {
        val input = StrictGuestInput(body, "", PROFILE_FIELDS + "isActive")
        return UpdateGuestCommand(
            accommodationId,
            guestId,
            input.patch("fullName") { input.text(it) },
            input.patch("phone") { input.text(it) },
            input.patch("email") { input.text(it) },
            input.patch("nationality") { input.text(it) },
            input.patch("source") { input.text(it) },
            input.patch("tags") { input.strings(it) },
            input.patch("note") { input.text(it) },
            input.patch("isActive") { input.boolean(it) },
        )
    }

    fun createCheckinGroup(
        accommodationId: String,
        body: JsonNode?,
    ): CreateCheckinGroupCommand {
        val input = StrictGuestInput(body, "", GROUP_FIELDS)
        return CreateCheckinGroupCommand(
            accommodationId,
            input.date("checkInDate"),
            input.date("checkOutDate"),
            input.text("purpose"),
            input.text("roomPreference"),
            input.text("otaSource"),
            person(input.child("representative")),
            input.optionalChildren("members").map(::person),
            input.text("preferredRoomTypeId"),
            purposeDetail = input.text("purposeDetail"),
            paymentMode = input.text("paymentMode"),
        )
    }

    fun declaredPerson(body: JsonNode?): PersonInput = person(StrictGuestInput(body, "person", PERSON_FIELDS))

    fun correctIdentity(
        accommodationId: String,
        identityId: String,
        body: JsonNode?,
    ): CorrectGuestIdentityCommand {
        val input = StrictGuestInput(body, "", setOf("person", "reason"))
        val fields = input.child("person")
        fields.allow(setOf("fullName", "dateOfBirth", "gender", "nationality", "documentType", "documentNumber", "phone", "address"))
        return CorrectGuestIdentityCommand(
            accommodationId,
            identityId,
            person(fields),
            input.text("reason"),
        )
    }

    private fun person(input: StrictGuestInput): PersonInput {
        input.allow(PERSON_FIELDS)
        return PersonInput(
            input.text("fullName"),
            input.text("dateOfBirth"),
            input.text("documentType"),
            input.text("documentNumber"),
            input.text("phone"),
            input.text("email"),
            input.text("address"),
            input.text("relation"),
            input.text("gender"),
            input.text("nationality"),
            input.text("stayPurpose"),
            input.text("stayPurposeDetail"),
        )
    }

    private companion object {
        val PROFILE_FIELDS = setOf("fullName", "phone", "email", "nationality", "source", "tags", "note")
        val GROUP_FIELDS =
            setOf(
                "checkInDate",
                "checkOutDate",
                "purpose",
                "purposeDetail",
                "paymentMode",
                "roomPreference",
                "preferredRoomTypeId",
                "otaSource",
                "representative",
                "members",
            )
        val PERSON_FIELDS =
            setOf(
                "fullName",
                "dateOfBirth",
                "documentType",
                "documentNumber",
                "phone",
                "email",
                "address",
                "relation",
                "gender",
                "nationality",
                "stayPurpose",
                "stayPurposeDetail",
            )
    }
}

private class StrictGuestInput(
    body: JsonNode?,
    private val path: String,
    allowed: Set<String>?,
) {
    private val node: JsonNode = body?.takeIf { it.isObject } ?: invalid(path.ifEmpty { "body" }, "must be an object")

    init {
        allowed?.let(::allow)
    }

    fun allow(allowed: Set<String>) {
        node
            .fieldNames()
            .asSequence()
            .firstOrNull { it !in allowed }
            ?.let { invalid(field(it), "is not a supported field") }
    }

    fun text(name: String): String? {
        val value = node[name]?.takeUnless { it.isNull } ?: return null
        if (!value.isTextual) invalid(field(name), "must be a string")
        return value.textValue()
    }

    fun boolean(name: String): Boolean? {
        val value = node[name]?.takeUnless { it.isNull } ?: return null
        if (!value.isBoolean) invalid(field(name), "must be a Boolean")
        return value.booleanValue()
    }

    fun strings(name: String): List<String>? {
        val value = node[name]?.takeUnless { it.isNull } ?: return null
        if (!value.isArray || value.any { !it.isTextual }) invalid(field(name), "must be an array of strings")
        return value.map(JsonNode::textValue)
    }

    fun date(name: String): LocalDate {
        val value = text(name) ?: invalid(field(name), "is required")
        return try {
            LocalDate.parse(value)
        } catch (_: DateTimeParseException) {
            invalid(field(name), "must be an ISO date")
        }
    }

    fun child(name: String): StrictGuestInput = StrictGuestInput(node[name], field(name), null)

    fun optionalChildren(name: String): List<StrictGuestInput> = if (node.has(name)) children(name) else emptyList()

    fun children(name: String): List<StrictGuestInput> {
        val value = node[name]?.takeIf { it.isArray } ?: invalid(field(name), "must be an array")
        return value.mapIndexed { index, item -> StrictGuestInput(item, "${field(name)}[$index]", null) }
    }

    /** Absent keeps the stored value; present (including null) replaces it. */
    fun <T> patch(
        name: String,
        read: (String) -> T?,
    ): PatchValue<T> = if (node.has(name)) PatchValue.Replace(read(name)) else PatchValue.Keep

    private fun field(name: String) = if (path.isEmpty()) name else "$path.$name"

    private fun invalid(
        field: String,
        problem: String,
    ): Nothing =
        throw GuestOperationException(
            "GUEST_INVALID_INPUT",
            GuestOperationFailureKind.INVALID_INPUT,
            "$field $problem",
            mapOf("field" to field),
        )
}
