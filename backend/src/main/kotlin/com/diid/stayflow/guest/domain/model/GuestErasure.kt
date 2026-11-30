package com.diid.stayflow.guest.domain.model

/**
 * What replaces a guest's sensitive data when the guest asks for erasure while a booking is still open. The stay goes
 * on, so the row cannot be deleted: its sealed payload is overwritten with these placeholders and the row is marked
 * (`anonymised_at`). Readers must test that marker, never compare text with these values.
 */
object GuestErasure {
    /** Replaces every text field (name, email, address). */
    const val TEXT = "Ẩn danh"

    /** Replaces a phone number. */
    const val PHONE = "0000000000"

    /** Replaces an identity document number. */
    const val DOCUMENT_NUMBER = "000000000000"

    /**
     * The overwritten payload of [data]: a field the guest never gave stays absent, so no value is invented. The date of
     * birth and free-text notes are dropped (a date has no placeholder); the document type and relation are not personal.
     */
    fun overwrite(data: PersonalData): PersonalData =
        PersonalData(
            fullName = TEXT,
            dateOfBirth = null,
            documentType = data.documentType,
            documentNumber = data.documentNumber?.let { DOCUMENT_NUMBER },
            phone = data.phone?.let { PHONE },
            email = data.email?.let { TEXT },
            address = TEXT,
            relation = data.relation,
            stayPurpose = data.stayPurpose,
            stayPurposeDetail = null,
        )

    /** The overwritten contact of a guest profile. */
    fun overwrite(contact: GuestContact): GuestContact =
        GuestContact(
            fullName = TEXT,
            phone = contact.phone?.let { PHONE },
            email = contact.email?.let { TEXT },
            note = null,
        )
}
