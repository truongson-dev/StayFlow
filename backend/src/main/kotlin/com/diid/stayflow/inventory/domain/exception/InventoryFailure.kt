package com.diid.stayflow.inventory.domain.exception

enum class InventoryFailureKind {
    INVALID_INPUT,
    UNAUTHENTICATED,
    FORBIDDEN,
    NOT_FOUND,
    CONFLICT,
    UNAVAILABLE,
}

/** [code] is the stable client contract; [params] carry the values a client needs to explain it. */
class InventoryFailure(
    val code: String,
    val kind: InventoryFailureKind,
    message: String,
    val params: Map<String, Any> = emptyMap(),
) : RuntimeException(message)

fun invalid(
    message: String,
    code: String = "INVENTORY_INVALID_INPUT",
    params: Map<String, Any> = emptyMap(),
): Nothing = throw InventoryFailure(code, InventoryFailureKind.INVALID_INPUT, message, params)

/** Invalid request value named by its request field. */
fun invalidField(
    field: String,
    message: String,
): Nothing = invalid(message, params = mapOf("field" to field))

fun forbidden(message: String = "Operation is not permitted"): Nothing =
    throw InventoryFailure("INVENTORY_FORBIDDEN", InventoryFailureKind.FORBIDDEN, message)

fun missing(message: String = "Inventory resource not found"): Nothing =
    throw InventoryFailure("INVENTORY_NOT_FOUND", InventoryFailureKind.NOT_FOUND, message)

fun conflict(
    message: String,
    code: String = "INVENTORY_CONFLICT",
    params: Map<String, Any> = emptyMap(),
): Nothing = throw InventoryFailure(code, InventoryFailureKind.CONFLICT, message, params)
