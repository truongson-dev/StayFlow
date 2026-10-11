package com.diid.stayflow.guest.domain.service

import com.diid.stayflow.guest.domain.exception.invalidGuestInput
import com.diid.stayflow.guest.domain.model.GuestSource
import java.text.Normalizer
import java.util.Locale

/** Normalizes and validates contact-profile fields exactly as they are stored. */
class GuestProfileRules {
    fun fullName(value: String?): String {
        val name = text(value) ?: invalidGuestInput("fullName", "fullName is required")
        if (name.length !in 2..120) invalidGuestInput("fullName", "fullName must have 2 to 120 characters")
        return name
    }

    fun phone(value: String?): String? {
        val phone = value?.replace(WHITESPACE, "")?.ifEmpty { null } ?: return null
        if (phone.length > 20) invalidGuestInput("phone", "phone must have at most 20 characters")
        return phone
    }

    fun email(
        value: String?,
        field: String = "email",
    ): String? {
        val email = value?.trim()?.lowercase(Locale.ROOT)?.ifEmpty { null } ?: return null
        if (email.length > 254 || !EMAIL.matches(email)) invalidGuestInput(field, "$field is not a valid email address")
        return email
    }

    /** Two spellings of one name: equal after [text] normalization, ignoring case. */
    fun sameName(
        first: String,
        second: String,
    ): Boolean = text(first)?.lowercase(Locale.ROOT) == text(second)?.lowercase(Locale.ROOT)

    fun nationality(
        value: String?,
        field: String = "nationality",
    ): String? {
        val code = value?.trim()?.uppercase(Locale.ROOT)?.ifEmpty { null } ?: return null
        if (!NATIONALITY.matches(code)) invalidGuestInput(field, "$field must be an ISO 3166 alpha-2 code")
        return code
    }

    fun source(value: String?): GuestSource {
        if (value == null) return GuestSource.DIRECT
        return GuestSource.entries.firstOrNull { it.name == value } ?: invalidGuestInput("source", "source is not supported")
    }

    fun tags(values: List<String>?): List<String> {
        val tags =
            values.orEmpty().map {
                val tag = it.trim().uppercase(Locale.ROOT)
                if (tag.length !in 1..32) invalidGuestInput("tags", "Each tag must have 1 to 32 characters")
                tag
            }
        return tags.distinct().also { if (it.size > 20) invalidGuestInput("tags", "At most 20 tags are allowed") }
    }

    fun note(value: String?): String? {
        val note = value?.trim()?.ifEmpty { null } ?: return null
        if (note.length > 500) invalidGuestInput("note", "note must have at most 500 characters")
        return note
    }

    companion object {
        private val WHITESPACE = Regex("\\s+")

        /** Lookup normalization only; encrypted values and existing phone hashes are unchanged. */
        fun phoneSearchKey(value: String?): String? {
            val text = value?.trim()?.takeIf { it.matches(Regex("[+0-9 ()\\s.-]+")) } ?: return null
            val compact = text.replace(Regex("[ ()\\s.-]"), "")
            return when {
                compact.matches(Regex("\\+84[0-9]{9,10}")) -> "0" + compact.drop(3)
                compact.matches(Regex("0084[0-9]{9,10}")) -> "0" + compact.drop(4)
                compact.isNotEmpty() -> compact
                else -> null
            }
        }

        private val MARKS = Regex("\\p{M}+")

        /** Lookup folding only: case, Vietnamese marks (`đ` too) and spacing aside. */
        private fun textSearchKey(value: String?): String? =
            value
                ?.trim()
                ?.takeIf { it.isNotEmpty() }
                ?.let { Normalizer.normalize(it.lowercase(Locale.ROOT), Normalizer.Form.NFD) }
                ?.replace(MARKS, "")
                ?.replace('đ', 'd')
                ?.replace(WHITESPACE, " ")

        /**
         * Every word of [query] appears in [value], in any order and without marks, so `NGUYEN VAN A` or `A Nguyen`
         * from an OTA finds `Nguyễn Văn A`.
         */
        fun matchesText(
            value: String?,
            query: String,
        ): Boolean {
            val target = textSearchKey(value) ?: return false
            val words = textSearchKey(query)?.split(' ') ?: return false
            return words.all(target::contains)
        }

        private val NATIONALITY = Regex("^[A-Z]{2}$")

        /** The same address shape the guest PWA already enforces. */
        val EMAIL = Regex("^[\\w.-]+@([\\w-]+\\.)+[\\w-]{2,4}$")

        /** NFKC, trimmed and with inner whitespace collapsed; blank becomes null. */
        fun text(value: String?): String? =
            value
                ?.let { Normalizer.normalize(it, Normalizer.Form.NFKC).trim().replace(WHITESPACE, " ") }
                ?.ifEmpty { null }
    }
}
