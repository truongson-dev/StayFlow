package com.diid.stayflow.support.domain.model

import com.diid.stayflow.support.domain.exception.conflict
import com.diid.stayflow.support.domain.exception.invalid
import java.time.Instant
import java.util.Locale

/**
 * A free-trial registration submitted from the public website. There is no hotel or account yet;
 * the first Agency to claim the request owns its follow-up until it is completed, cancelled or released by Admin.
 * [language] is the website language the visitor wrote in; every mail to the visitor uses it.
 * A cancelled request records why ([cancelReason]) and an internal [cancelNote]; requests cancelled before reasons
 * existed have neither.
 */
class TrialRequest private constructor(
    val id: String,
    val code: String,
    val fullName: String,
    val phone: String,
    val email: String,
    val need: String,
    val note: String?,
    val language: String,
    val status: TrialRequestStatus,
    val claimedByAgencyId: String?,
    val claimedAt: Instant?,
    val cancelReason: TrialRequestCancelReason?,
    val cancelNote: String?,
    val createdAt: Instant,
    val updatedAt: Instant,
) {
    /** The phone as compared for duplicates: [phoneKey] of [phone]. */
    val phoneKey: String get() = phoneKey(phone)

    init {
        if (id.isBlank() || code.isBlank()) invalid("Trial request identifiers are required")
        if (fullName.isBlank() || fullName.length > FULL_NAME_MAX) {
            invalid(
                "Full name is required and at most $FULL_NAME_MAX characters",
                params =
                    mapOf(
                        "field" to "fullName",
                        "max" to FULL_NAME_MAX,
                    ),
            )
        }
        if (phone.isBlank() || phone.length > PHONE_MAX) {
            invalid("Phone is required and at most $PHONE_MAX characters", params = mapOf("field" to "phone", "max" to PHONE_MAX))
        }
        if (email.isBlank() || email.length > EMAIL_MAX || !EMAIL.matches(email)) {
            invalid("A valid email is required", params = mapOf("field" to "email", "max" to EMAIL_MAX))
        }
        if (need.isBlank() || need.length > NEED_MAX) {
            invalid("Need is required and at most $NEED_MAX characters", params = mapOf("field" to "need", "max" to NEED_MAX))
        }
        if (note != null && note.length > NOTE_MAX) {
            invalid("Note is at most $NOTE_MAX characters", params = mapOf("field" to "note", "max" to NOTE_MAX))
        }
        if (language !in LANGUAGES) invalid("Language must be one of $LANGUAGES", params = mapOf("field" to "language"))
        if (claimedByAgencyId?.isBlank() == true) invalid("Agency identifier is required")
        if ((claimedByAgencyId == null) != (claimedAt == null)) invalid("Claim records both Agency and time")
        when (status) {
            TrialRequestStatus.OPEN -> if (claimedByAgencyId != null) invalid("An open trial request has no claiming Agency")

            TrialRequestStatus.CLAIMED,
            TrialRequestStatus.COMPLETED,
            -> if (claimedByAgencyId == null) invalid("A claimed trial request records its Agency")

            TrialRequestStatus.CANCELLED -> Unit
        }
        if (status != TrialRequestStatus.CANCELLED && (cancelReason != null || cancelNote != null)) {
            invalid("Only a cancelled trial request records a cancel reason")
        }
        if (cancelNote != null && (cancelNote.isBlank() || cancelNote.length > CANCEL_NOTE_MAX)) {
            invalid(
                "Cancel note is at most $CANCEL_NOTE_MAX characters",
                params = mapOf("field" to "cancelNote", "max" to CANCEL_NOTE_MAX),
            )
        }
        if (cancelNote != null && cancelReason == null) invalid("A cancel note needs its reason")
        if (cancelReason == TrialRequestCancelReason.OTHER && cancelNote == null) {
            invalid("Cancel note is required for the reason OTHER", params = mapOf("field" to "cancelNote"))
        }
    }

    /** Still waiting for an Agency or followed up by one; a second registration with the same contact is refused. */
    val active: Boolean get() = status == TrialRequestStatus.OPEN || status == TrialRequestStatus.CLAIMED

    fun claim(
        agencyId: String,
        now: Instant,
    ): TrialRequest {
        if (status != TrialRequestStatus.OPEN) conflict("Trial request is already claimed", "SUPPORT_TRIAL_ALREADY_CLAIMED")
        return copy(TrialRequestStatus.CLAIMED, agencyId, now, now)
    }

    fun complete(now: Instant): TrialRequest {
        if (status != TrialRequestStatus.CLAIMED) conflict("Only a claimed trial request can be completed", "SUPPORT_TRIAL_NOT_CLAIMED")
        return copy(TrialRequestStatus.COMPLETED, claimedByAgencyId, claimedAt, now)
    }

    fun cancel(
        reason: TrialRequestCancelReason,
        note: String?,
        now: Instant,
    ): TrialRequest {
        if (!active) conflict("Trial request is already closed", "SUPPORT_TRIAL_CLOSED")
        return copy(TrialRequestStatus.CANCELLED, claimedByAgencyId, claimedAt, now, reason, note?.trim()?.takeIf { it.isNotEmpty() })
    }

    fun release(now: Instant): TrialRequest {
        if (status != TrialRequestStatus.CLAIMED) conflict("Only a claimed trial request can be released", "SUPPORT_TRIAL_NOT_CLAIMED")
        return copy(TrialRequestStatus.OPEN, null, null, now)
    }

    private fun copy(
        status: TrialRequestStatus,
        claimedByAgencyId: String?,
        claimedAt: Instant?,
        now: Instant,
        cancelReason: TrialRequestCancelReason? = null,
        cancelNote: String? = null,
    ) = TrialRequest(
        id,
        code,
        fullName,
        phone,
        email,
        need,
        note,
        language,
        status,
        claimedByAgencyId,
        claimedAt,
        cancelReason,
        cancelNote,
        createdAt,
        now,
    )

    companion object {
        const val FULL_NAME_MAX = 120
        const val PHONE_MAX = 32
        const val EMAIL_MAX = 254
        const val NEED_MAX = 500
        const val NOTE_MAX = 2000
        const val CANCEL_NOTE_MAX = 500

        /** The website languages; anything else is refused rather than guessed. */
        val LANGUAGES = setOf("vi", "en", "ko")
        private val EMAIL = Regex("^[^\\s@]+@[^\\s@]+$")
        private val PHONE_SEPARATORS = Regex("[\\s().-]")

        /**
         * Spaces, dots, dashes and parentheses dropped and a `+84`/`0084` prefix written as `0`, so `+84 901-000-001`
         * and `0901000001` are one phone. The migration backfilling `phone_key` applies the same rule.
         */
        fun phoneKey(phone: String): String {
            val compact = phone.replace(PHONE_SEPARATORS, "")
            return when {
                compact.startsWith("+84") -> "0" + compact.drop(3)
                compact.startsWith("0084") -> "0" + compact.drop(4)
                else -> compact
            }.ifEmpty { phone.trim() }
        }

        /** The email as compared for duplicates. */
        fun emailKey(email: String): String = email.trim().lowercase(Locale.ROOT)

        fun submit(
            id: String,
            code: String,
            fullName: String,
            phone: String,
            email: String,
            need: String,
            note: String?,
            language: String,
            now: Instant,
        ) = TrialRequest(
            id,
            code,
            fullName.trim(),
            phone.trim(),
            email.trim(),
            need.trim(),
            note?.trim()?.takeIf { it.isNotEmpty() },
            language,
            TrialRequestStatus.OPEN,
            null,
            null,
            null,
            null,
            now,
            now,
        )

        internal fun rehydrate(
            id: String,
            code: String,
            fullName: String,
            phone: String,
            email: String,
            need: String,
            note: String?,
            language: String,
            status: TrialRequestStatus,
            claimedByAgencyId: String?,
            claimedAt: Instant?,
            cancelReason: TrialRequestCancelReason?,
            cancelNote: String?,
            createdAt: Instant,
            updatedAt: Instant,
        ) = TrialRequest(
            id,
            code,
            fullName,
            phone,
            email,
            need,
            note,
            language,
            status,
            claimedByAgencyId,
            claimedAt,
            cancelReason,
            cancelNote,
            createdAt,
            updatedAt,
        )
    }
}
