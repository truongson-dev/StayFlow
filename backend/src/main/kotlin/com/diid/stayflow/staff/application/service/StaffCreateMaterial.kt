package com.diid.stayflow.staff.application.service

import com.diid.stayflow.staff.application.command.CreateStaffCommand
import com.diid.stayflow.staff.application.port.outbound.InitialStaffAccess
import com.diid.stayflow.staff.application.port.outbound.StaffVerificationAction
import com.diid.stayflow.staff.domain.exception.invalid
import com.diid.stayflow.staff.domain.model.StaffProfile
import java.security.MessageDigest

class StaffCreateMaterial {
    fun validate(input: CreateStaffCommand) {
        if (input.password.length !in 6..128) {
            invalid(
                "Initial password must contain 6 to 128 characters, including a letter and a digit",
                "STAFF_PASSWORD_LENGTH",
                mapOf("min" to 6, "max" to 128),
            )
        }
        if (input.password.none { it.isLetter() } || input.password.none { it in '0'..'9' }) {
            invalid("Password must include a letter and a digit", "INVALID_PASSWORD", mapOf("min" to 6, "max" to 128))
        }
        StaffProfile.register(
            "validation",
            input.accommodationId,
            StaffProfile.normalizeEmail(
                input.email,
            ),
            input.name.trim(),
            input.phone?.trim()?.takeIf {
                it.isNotEmpty()
            },
            java.time.Instant.EPOCH,
        )
        if (input.roleCode.isBlank()) invalid("Role is required")
    }

    fun bind(
        input: CreateStaffCommand,
        access: InitialStaffAccess,
    ): StaffVerificationAction {
        val values =
            listOf(
                "STAFF_CREATE",
                input.accommodationId,
                StaffProfile.normalizeEmail(input.email),
                input.name.trim(),
                input.phone?.trim().orEmpty(),
                digest(input.password),
                input.roleCode,
                access.snapshot,
            )
        return StaffVerificationAction("staff.create-manager", input.accommodationId, values.joinToString("") { "${it.length}:$it" })
    }

    private fun digest(value: String) =
        MessageDigest.getInstance("SHA-256").digest(value.toByteArray(Charsets.UTF_8)).joinToString("") {
            "%02x".format(it)
        }
}
