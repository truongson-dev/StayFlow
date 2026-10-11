package com.diid.stayflow.audit.application.service

import java.time.Instant

/** Bounds protect persistence and query construction; business fields remain owned by each producer. */
internal object AuditInput {
    val ACTION = Regex("[a-z][a-z0-9_.-]{1,159}")
    val TYPE = Regex("[a-z][a-z0-9_]{0,79}")
    val MIN_TIME: Instant = Instant.parse("0001-01-01T00:00:00Z")
    val MAX_TIME: Instant = Instant.parse("9999-12-31T23:59:59Z")

    fun identifier(value: String) = value.isNotBlank() && value.length <= 200 && '\u0000' !in value

    fun optionalIdentifier(value: String?) = value == null || identifier(value)

    fun payload(value: Any?) {
        var nodes = 0
        var characters = 0

        fun visit(
            part: Any?,
            depth: Int,
        ) {
            require(depth <= 16 && ++nodes <= 100_000) { "Audit payload is too complex" }
            when (part) {
                null, is Boolean, is Byte, is Short, is Int, is Long -> {
                    Unit
                }

                is Float -> {
                    require(part.isFinite())
                }

                is Double -> {
                    require(part.isFinite())
                }

                is String -> {
                    require('\u0000' !in part)
                    characters += part.length
                    require(characters <= 1_000_000) { "Audit payload is too large" }
                }

                is Map<*, *> -> {
                    part.forEach { (key, child) ->
                        require(key is String && key.isNotBlank() && key.length <= 200)
                        visit(key, depth + 1)
                        visit(child, depth + 1)
                    }
                }

                is Collection<*> -> {
                    part.forEach { visit(it, depth + 1) }
                }

                else -> {
                    error("Audit payload must contain only explicit JSON values")
                }
            }
        }
        visit(value, 0)
    }
}
