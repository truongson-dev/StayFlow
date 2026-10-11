package com.diid.stayflow.guest.domain.service

import com.diid.stayflow.guest.domain.exception.invalidGuestInput
import com.diid.stayflow.guest.domain.model.AgeGroup
import com.diid.stayflow.guest.domain.model.DocumentKey
import com.diid.stayflow.guest.domain.model.Gender
import com.diid.stayflow.guest.domain.model.IdentityRole
import com.diid.stayflow.guest.domain.model.Person
import com.diid.stayflow.guest.domain.model.PersonDraft
import com.diid.stayflow.guest.domain.model.PersonalData
import java.text.Normalizer
import java.time.LocalDate
import java.time.Period
import java.time.format.DateTimeParseException
import java.util.Locale

/**
 * Declared-person rules carried over from dioperator (D12): names without digits, a birth date no later than today,
 * a representative of any age, a document per nationality from [DOCUMENT_REQUIRED_AGE], and an address. The age group
 * follows the birth date (CI-02).
 */
class PersonRules(
    private val profiles: GuestProfileRules = GuestProfileRules(),
) {
    fun validate(
        draft: PersonDraft,
        role: IdentityRole,
        today: LocalDate,
        field: String,
        declaredAgeGroup: AgeGroup? = null,
        requirePurposeDetail: Boolean = true,
    ): Person {
        val name = GuestProfileRules.text(draft.fullName) ?: invalidGuestInput("$field.fullName", "fullName is required")
        if (name.length !in 2..120 || name.any(Char::isDigit)) {
            invalidGuestInput("$field.fullName", "fullName must have 2 to 120 characters and no digits")
        }
        val birth = birthDate(draft.dateOfBirth, today, "$field.dateOfBirth")
        val age = Period.between(birth, today).years
        // The birth date is always given, so a declared age group can only agree with it: prices and room capacity
        // count children by their real age (CI-02).
        val ageGroup = if (age < CHILD_UNDER_AGE) AgeGroup.CHILD else AgeGroup.ADULT
        if (declaredAgeGroup != null && declaredAgeGroup != ageGroup) {
            invalidGuestInput("$field.ageGroup", "ageGroup must be $ageGroup for this dateOfBirth")
        }
        val nationality = profiles.nationality(draft.nationality, "$field.nationality")
        val number = documentNumber(draft.documentNumber)
        val document =
            if (number == null) {
                if (age >= DOCUMENT_REQUIRED_AGE) invalidGuestInput("$field.documentNumber", "documentNumber is required")
                if (draft.documentType?.isNotBlank() == true) {
                    invalidGuestInput("$field.documentNumber", "documentNumber is required with documentType")
                }
                null
            } else {
                document(nationality, draft.documentType, number, field)
            }
        val address = GuestProfileRules.text(draft.address) ?: invalidGuestInput("$field.address", "address is required")
        if (address.length !in 5..300) invalidGuestInput("$field.address", "address must have 5 to 300 characters")
        val relation = GuestProfileRules.text(draft.relation)
        if (relation != null && relation.length > 60) invalidGuestInput("$field.relation", "relation must have at most 60 characters")
        val phone = draft.phone?.replace(WHITESPACE, "")?.ifEmpty { null }
        if (phone != null && phone.length > 20) invalidGuestInput("$field.phone", "phone must have at most 20 characters")
        val gender =
            draft.gender?.let { Gender.fromWire(it) ?: invalidGuestInput("$field.gender", "gender must be female, male or other") }
        val stayPurpose =
            draft.stayPurpose?.let { value ->
                com.diid.stayflow.guest.domain.model.StayPurpose.entries
                    .firstOrNull { it.wire == value }
                    ?.wire
                    ?: invalidGuestInput("$field.stayPurpose", "Unsupported stay purpose")
            }
        val detail = stayPurposeDetail(stayPurpose, draft.stayPurposeDetail, "$field.stayPurposeDetail", requirePurposeDetail)
        return Person(
            role,
            ageGroup,
            gender,
            nationality,
            PersonalData(
                name,
                birth,
                document?.documentType,
                document?.documentNumber,
                phone,
                profiles.email(draft.email, "$field.email"),
                address,
                relation,
                stayPurpose,
                detail,
            ),
        )
    }

    /** Product limit for free-form reasons; legacy omissions remain readable during unrelated corrections. */
    fun stayPurposeDetail(
        purpose: String?,
        value: String?,
        field: String,
        required: Boolean = true,
    ): String? {
        val detail = GuestProfileRules.text(value)
        if (purpose != "other") {
            if (detail != null) invalidGuestInput(field, "A detailed reason is only supported for other purpose")
            return null
        }
        if (detail == null && required) invalidGuestInput(field, "A detailed reason is required for other purpose")
        if (detail != null && (detail.length > 500 || detail.any { it.isISOControl() })) {
            invalidGuestInput(field, "A detailed reason must have at most 500 characters and no control characters")
        }
        return detail
    }

    private fun birthDate(
        value: String?,
        today: LocalDate,
        field: String,
    ): LocalDate {
        if (value.isNullOrBlank()) invalidGuestInput(field, "dateOfBirth is required")
        val date =
            try {
                LocalDate.parse(value.trim())
            } catch (_: DateTimeParseException) {
                invalidGuestInput(field, "dateOfBirth must be an ISO date")
            }
        if (date.isAfter(today) || date.year < 1900) invalidGuestInput(field, "dateOfBirth must not be in the future")
        return date
    }

    /** Internal document codes for declarations, not government integration codes. */
    private fun document(
        nationality: String?,
        declaredType: String?,
        number: String,
        field: String,
    ): DocumentKey {
        if (nationality == null) invalidGuestInput("$field.nationality", "nationality is required with a document")
        val accepted = if (nationality == VIETNAM) VIETNAM_DOCUMENT_TYPES else listOf(PASSPORT)
        val type = documentType(declaredType)?.ifEmpty { null } ?: accepted.first()
        if (type !in accepted) invalidGuestInput("$field.documentType", "documentType must be ${accepted.joinToString(" or ")}")
        val valid =
            when (type) {
                CITIZEN_CARD, "cmnd" -> CITIZEN_NUMBER.matches(number)
                "personal_identifier_notice" -> PERSONAL_IDENTIFIER.matches(number)
                PASSPORT -> number.length in 6..32
                else -> number.length in 1..32 && number.none { it.isISOControl() }
            }
        if (!valid) invalidGuestInput("$field.documentNumber", "documentNumber does not match the document type")
        return DocumentKey(type, number)
    }

    companion object {
        /** Prices and room capacity count a guest under 12 as a child. */
        const val CHILD_UNDER_AGE = 12

        /** Current declaration policy permits an omitted document for a guest under 14. */
        const val DOCUMENT_REQUIRED_AGE = 14
        const val VIETNAM = "VN"
        const val CITIZEN_CARD = "cccd"
        const val PASSPORT = "passport"
        val VIETNAM_DOCUMENT_TYPES =
            listOf(
                CITIZEN_CARD,
                "cmnd",
                "driving_license",
                PASSPORT,
                "birth_certificate",
                "health_insurance",
                "personal_identifier_notice",
            )
        private val PERSONAL_IDENTIFIER = Regex("^[0-9]{12}$")
        private val WHITESPACE = Regex("\\s+")
        private val CITIZEN_NUMBER = Regex("^(\\d{9}|\\d{12})$")

        /** NFKC, trimmed, inner whitespace collapsed and lower case. */
        fun documentType(value: String?): String? = GuestProfileRules.text(value)?.lowercase(Locale.ROOT)

        /** NFKC, trimmed, upper case and without any whitespace. */
        fun documentNumber(value: String?): String? =
            value
                ?.let {
                    Normalizer
                        .normalize(it, Normalizer.Form.NFKC)
                        .trim()
                        .uppercase(Locale.ROOT)
                        .replace(WHITESPACE, "")
                }?.ifEmpty { null }

        fun documentKey(
            type: String?,
            number: String?,
        ): DocumentKey? {
            val normalized = documentNumber(number) ?: return null
            return DocumentKey(documentType(type).orEmpty(), normalized)
        }
    }
}
