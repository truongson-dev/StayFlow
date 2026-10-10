package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.command.BookerInput
import com.diid.stayflow.booking.application.command.CreateBookingCommand
import java.security.MessageDigest

/** Length framing distinguishes null, delimiters inside contact/note fields and ordered room lists. No PII is stored. */
internal fun creationFingerprint(command: CreateBookingCommand): String {
    val fields = mutableListOf<Any?>()

    fun contact(value: BookerInput?) {
        fields.add(value != null)
        fields.addAll(listOf(value?.fullName, value?.phone, value?.email))
    }
    fields.addAll(
        listOf(
            command.bookerGuestId,
            command.checkIn,
            command.checkOut,
            command.source,
            command.status,
            command.note,
            command.voucherCode,
            command.bookingForOther,
            command.stayingGuestId,
        ),
    )
    contact(command.booker)
    contact(command.stayingGuest)
    fields.add(command.rooms?.size)
    command.rooms?.forEach { fields.addAll(listOf(it.roomTypeId, it.roomId, it.ratePlan)) }
    val canonical = fields.joinToString("") { value -> value?.toString()?.let { "${it.length}:$it" } ?: "-1:" }
    return MessageDigest.getInstance("SHA-256").digest(canonical.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }
}
