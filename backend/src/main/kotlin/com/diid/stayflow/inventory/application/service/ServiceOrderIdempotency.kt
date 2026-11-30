package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.command.CreateServiceOrderCommand
import com.diid.stayflow.inventory.application.port.outbound.InventoryCashBook
import com.diid.stayflow.inventory.application.port.outbound.InventoryLocks
import com.diid.stayflow.inventory.domain.exception.conflict
import com.diid.stayflow.inventory.domain.exception.invalidField
import com.diid.stayflow.inventory.domain.model.InventoryIdempotency
import com.diid.stayflow.inventory.domain.model.ServiceOrder
import java.security.MessageDigest
import java.util.UUID

/**
 * An order served at once is retried safely under the client's `Idempotency-Key`. A walk-in payment stores the key and
 * the request fingerprint on the order's cash line (finance), so a retry finds that line and replays its order instead
 * of serving twice; an order without a cash line (charged to a folio, or a walk-in of total 0) is found by the id
 * derived from the key. Retries of one key wait on a transaction-scoped advisory lock; a key already used for another request or
 * by another owner is `INVENTORY_IDEMPOTENCY_CONFLICT`.
 */
class ServiceOrderIdempotency(
    private val locks: InventoryLocks,
    private val cash: InventoryCashBook,
) {
    /** Returns the id of the order already paid under [retry], or null when the key is unused. */
    fun replayed(
        scope: InventoryScope,
        retry: InventoryIdempotency,
    ): String? {
        locks.acquire(scope.id, "inventory:idempotency:${retry.key}")
        val stored = cash.findByKey(scope.id, retry.key) ?: return null
        return stored.orderId?.takeIf { stored.fingerprint == retry.fingerprint } ?: reused()
    }

    companion object {
        /** Serving at once needs the header; the fingerprint is SHA-256 over the normalized request fields. */
        fun required(
            key: String?,
            vararg fields: Any?,
        ): InventoryIdempotency {
            val header = InventoryIdempotency.HEADER
            if (key == null) invalidField(header, "$header is required when an order is served")
            return InventoryIdempotency(key, fingerprint(*fields))
        }

        /** The id of the order created under [key]: stable per accommodation, so a retry finds the stored order. */
        fun orderId(
            accommodationId: String,
            key: String,
        ): String = UUID.nameUUIDFromBytes("inventory:service-order:$accommodationId:$key".toByteArray(Charsets.UTF_8)).toString()

        /** [stored] was created from the same request: type, booking, customer, method, note and items as sent. */
        fun sameOrder(
            stored: ServiceOrder,
            command: CreateServiceOrderCommand,
        ): Boolean =
            stored.type.name == command.type &&
                stored.bookingId == command.bookingId &&
                stored.reservationId == command.reservationId &&
                stored.customerName == command.customerName?.trim()?.ifEmpty { null } &&
                stored.paymentMethod?.name == command.paymentMethod &&
                stored.note == command.note?.trim()?.ifEmpty { null } &&
                stored.items.map { it.itemId to it.qty }.sortedWith(compareBy({ it.first }, { it.second })) ==
                command.items.map { it.itemId to it.qty }.sortedWith(compareBy({ it.first }, { it.second }))

        fun reused(): Nothing = conflict("Idempotency-Key was already used for a different request", "INVENTORY_IDEMPOTENCY_CONFLICT")

        private fun fingerprint(vararg fields: Any?): String {
            val canonical = fields.joinToString("\u0000") { it?.toString()?.let { value -> "v:$value" } ?: "null" }
            return MessageDigest
                .getInstance("SHA-256")
                .digest(canonical.toByteArray(Charsets.UTF_8))
                .joinToString("") { "%02x".format(it) }
        }
    }
}
