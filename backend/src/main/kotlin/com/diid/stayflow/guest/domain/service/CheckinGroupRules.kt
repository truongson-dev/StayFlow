package com.diid.stayflow.guest.domain.service

import com.diid.stayflow.guest.domain.exception.checkinGroupClosed
import com.diid.stayflow.guest.domain.exception.guestConflict
import com.diid.stayflow.guest.domain.exception.invalidGuestInput
import com.diid.stayflow.guest.domain.model.CheckinGroup
import com.diid.stayflow.guest.domain.model.CheckinGroupStatus
import com.diid.stayflow.guest.domain.model.GroupPaymentMode
import com.diid.stayflow.guest.domain.model.OtaSource
import com.diid.stayflow.guest.domain.model.RoomPreference
import com.diid.stayflow.guest.domain.model.StayPurpose
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/** Lifecycle of a self-declared check-in group: SUBMITTED → USED, or EXPIRED when unused. */
class CheckinGroupRules {
    fun purpose(value: String?): StayPurpose =
        StayPurpose.entries.firstOrNull { it.wire == value } ?: invalidGuestInput("purpose", "purpose is not supported")

    fun roomPreference(value: String?): RoomPreference =
        RoomPreference.entries.firstOrNull { it.wire == value } ?: invalidGuestInput("roomPreference", "roomPreference is not supported")

    /** Only a group of two or more guests is asked how it pays, and only at a hotel whose money StayFlow holds. */
    fun paymentMode(
        value: String?,
        people: Int,
        native: Boolean,
    ): GroupPaymentMode? {
        if (value == null) return null
        if (!native) invalidGuestInput("paymentMode", "paymentMode needs a hotel run on StayFlow")
        if (people < 2) invalidGuestInput("paymentMode", "paymentMode needs two or more guests")
        return GroupPaymentMode.entries.firstOrNull { it.name == value } ?: invalidGuestInput("paymentMode", "paymentMode is not supported")
    }

    /** Omitting the optional booking channel keeps it unknown; no channel is inferred. */
    fun otaSource(value: String?): OtaSource? =
        value?.let { source ->
            OtaSource.entries.firstOrNull { it.wire == source } ?: invalidGuestInput("otaSource", "otaSource is not supported")
        }

    /**
     * A group expires 24 hours after its check-out date begins in the accommodation's time zone, or
     * [unusedDeclarationDays] after creation when that is earlier. The arrival must fall inside that window.
     */
    fun expiry(
        checkInDate: LocalDate,
        checkOutDate: LocalDate,
        today: LocalDate,
        zone: ZoneId,
        now: Instant,
        unusedDeclarationDays: Int,
    ): Instant {
        if (checkInDate.isBefore(today)) invalidGuestInput("checkInDate", "checkInDate must not be in the past")
        if (!checkOutDate.isAfter(checkInDate)) invalidGuestInput("checkOutDate", "checkOutDate must be after checkInDate")
        val unused = now.plus(Duration.ofDays(unusedDeclarationDays.toLong()))
        if (!checkInDate.atStartOfDay(zone).toInstant().isBefore(unused)) {
            invalidGuestInput("checkInDate", "checkInDate is too far ahead to declare now", mapOf("maxDays" to unusedDeclarationDays))
        }
        val afterStay = checkOutDate.plusDays(1).atStartOfDay(zone).toInstant()
        return minOf(afterStay, unused)
    }

    fun requireOpen(
        group: CheckinGroup,
        now: Instant,
    ) {
        if (!group.open(now)) checkinGroupClosed()
    }

    /**
     * Idempotent once every member has a reservation. Like expiry, completion revokes the
     * guest's browser token (G4): the declared documents now belong to the stay, not to the browser.
     */
    fun markUsed(
        group: CheckinGroup,
        now: Instant,
    ): CheckinGroup {
        if (group.status == CheckinGroupStatus.USED) return group
        requireOpen(group, now)
        return group.copy(status = CheckinGroupStatus.USED, tokenHash = null, updatedAt = now)
    }

    /** Expiry keeps the row for reporting but revokes the guest's browser token. */
    fun expire(
        group: CheckinGroup,
        now: Instant,
    ): CheckinGroup = group.copy(status = CheckinGroupStatus.EXPIRED, tokenHash = null, updatedAt = now)
}
