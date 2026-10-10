package com.diid.stayflow.inventory.domain.model

import com.diid.stayflow.inventory.domain.exception.invalid
import com.diid.stayflow.inventory.domain.exception.invalidField
import java.time.Instant

/** Contact fields a supplier keeps; every value is trimmed and blank means absent. */
data class SupplierDetails(
    val name: String,
    val phone: String?,
    val email: String?,
    val taxCode: String?,
    val address: String?,
    val note: String?,
) {
    companion object {
        fun of(
            name: String?,
            phone: String?,
            email: String?,
            taxCode: String?,
            address: String?,
            note: String?,
        ): SupplierDetails {
            val mail = optionalText(email, "email", InventoryTextLimits.EMAIL)
            if (mail != null && !EMAIL.matches(mail)) invalidField("email", "email is not an address")
            return SupplierDetails(
                requiredText(name, "name", InventoryTextLimits.NAME),
                optionalText(phone, "phone", InventoryTextLimits.PHONE),
                mail,
                optionalText(taxCode, "taxCode", InventoryTextLimits.TAX_CODE),
                optionalText(address, "address", InventoryTextLimits.ADDRESS),
                optionalText(note, "note", InventoryTextLimits.NOTE),
            )
        }

        private val EMAIL = Regex("^[^@\\s]+@[^@\\s]+$")
    }
}

/** A supplier of the accommodation; deleting one only deactivates it (`is_active = false`). */
data class Supplier(
    val id: String,
    val accommodationId: String,
    val code: String,
    val details: SupplierDetails,
    val active: Boolean,
    val createdAt: Instant,
    val updatedAt: Instant,
) {
    init {
        if (id.isBlank() || accommodationId.isBlank() || code.isBlank()) invalid("Invalid supplier")
    }

    fun revise(
        details: SupplierDetails,
        active: Boolean,
        now: Instant,
    ) = copy(details = details, active = active, updatedAt = maxOf(now, updatedAt))

    companion object {
        fun register(
            id: String,
            accommodationId: String,
            code: String,
            details: SupplierDetails,
            now: Instant,
        ) = Supplier(id, accommodationId, code, details, true, now, now)
    }
}
