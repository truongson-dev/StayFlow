package com.diid.stayflow.finance.domain.model

import com.diid.stayflow.finance.domain.exception.invalidField

/**
 * Whom to call about a debt. The debt keeps its own copy, typed or taken from a supplier when it was opened, so a later
 * supplier edit never rewrites a past debt. Every part is optional; each is trimmed and blank means absent. The phone is
 * free text like a supplier's and the email follows the supplier's rule, so any supplier contact is a valid debt contact.
 */
data class DebtContact(
    val name: String?,
    val phone: String?,
    val email: String?,
) {
    /** The contact after a patch: an absent change keeps the part, `FieldChange(null)` clears it. */
    fun revise(
        name: FieldChange<String?>?,
        phone: FieldChange<String?>?,
        email: FieldChange<String?>?,
    ) = of(
        if (name != null) name.value else this.name,
        if (phone != null) phone.value else this.phone,
        if (email != null) email.value else this.email,
    )

    companion object {
        val NONE = DebtContact(null, null, null)

        private val EMAIL = Regex("^[^@\\s]+@[^@\\s]+$")

        fun of(
            name: String?,
            phone: String?,
            email: String?,
        ): DebtContact {
            val mail = optionalText(email, "contactEmail", FinanceTextLimits.CONTACT_EMAIL)
            if (mail != null && !EMAIL.matches(mail)) invalidField("contactEmail", "contactEmail is not an address")
            return DebtContact(
                optionalText(name, "contactName", FinanceTextLimits.CONTACT_NAME),
                optionalText(phone, "contactPhone", FinanceTextLimits.CONTACT_PHONE),
                mail,
            )
        }

        /** A contact copied from a record nobody can correct here: a part that breaks a rule is left out, never an error. */
        fun usable(
            name: String?,
            phone: String?,
            email: String?,
        ) = DebtContact(
            fit(name, FinanceTextLimits.CONTACT_NAME),
            fit(phone, FinanceTextLimits.CONTACT_PHONE),
            fit(email, FinanceTextLimits.CONTACT_EMAIL)?.takeIf(EMAIL::matches),
        )

        private fun fit(
            value: String?,
            max: Int,
        ) = value?.trim()?.takeIf { it.isNotEmpty() && it.length <= max }
    }
}
