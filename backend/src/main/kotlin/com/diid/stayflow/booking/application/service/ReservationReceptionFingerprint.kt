package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.command.ReceiveReservationCommand
import java.security.MessageDigest

/** Length-framed ordered inputs; only a digest is stored, never guest documents or credentials. */
internal fun receptionFingerprint(command: ReceiveReservationCommand): String {
    val fields =
        mutableListOf<Any?>(
            command.roomId,
            command.checkOut,
            command.ratePlan ?: "DAY",
            command.checkinGroupCode,
            command.sharedFolioId,
            command.applyEarlySurcharge,
        )
    fields += command.people.size
    command.people.forEach {
        fields.addAll(
            listOf(
                it.identityId,
                it.fullName,
                it.dateOfBirth,
                it.gender,
                it.nationality,
                it.documentType,
                it.documentNumber,
                it.phone,
                it.email,
                it.address,
                it.ageGroup,
                it.stayPurpose,
                it.stayPurposeDetail,
            ),
        )
    }
    val canonical = fields.joinToString("") { value -> value?.toString()?.let { "${it.length}:$it" } ?: "-1:" }
    return MessageDigest.getInstance("SHA-256").digest(canonical.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }
}
