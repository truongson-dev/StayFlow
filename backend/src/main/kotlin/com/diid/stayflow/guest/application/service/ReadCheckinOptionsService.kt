package com.diid.stayflow.guest.application.service

import com.diid.stayflow.guest.application.port.inbound.ReadCheckinOptionsUseCase
import com.diid.stayflow.guest.application.port.outbound.GuestRetentionPolicies
import com.diid.stayflow.guest.application.port.outbound.GuestRoomAvailability
import com.diid.stayflow.guest.application.port.outbound.GuestRoomTypes
import com.diid.stayflow.guest.application.port.outbound.GuestUnitOfWork
import com.diid.stayflow.guest.application.result.CheckinOptionsResult
import com.diid.stayflow.guest.application.result.CheckinRoomTypeResult
import com.diid.stayflow.guest.domain.exception.invalidGuestInput
import com.diid.stayflow.guest.domain.service.CheckinGroupRules
import java.time.Clock
import java.time.LocalDate

class ReadCheckinOptionsService(
    private val work: GuestUnitOfWork,
    private val access: GuestAccess,
    private val types: GuestRoomTypes,
    private val policies: GuestRetentionPolicies,
    private val clock: Clock,
    private val boundary: GuestBoundary,
    private val availability: GuestRoomAvailability,
    private val rules: CheckinGroupRules,
) : ReadCheckinOptionsUseCase {
    override fun execute(
        accommodationId: String,
        checkInDate: LocalDate?,
        checkOutDate: LocalDate?,
    ): CheckinOptionsResult =
        boundary.execute {
            work.execute {
                val hotel = access.public(accommodationId)
                val today = clock.today(hotel)
                val retentionDays = policies.retention(hotel.id).unusedDeclarationDays
                if ((checkInDate == null) != (checkOutDate == null)) {
                    invalidGuestInput(
                        if (checkInDate == null) "checkInDate" else "checkOutDate",
                        "Both dates are required to read availability",
                    )
                }
                val counts =
                    if (checkInDate != null && checkOutDate != null) {
                        rules.expiry(
                            checkInDate,
                            checkOutDate,
                            today,
                            hotel.zone,
                            clock.instant(),
                            retentionDays,
                        )
                        availability.counts(hotel.id, checkInDate, checkOutDate)
                    } else {
                        null
                    }
                CheckinOptionsResult(
                    hotel.name,
                    today,
                    today.plusDays(retentionDays.toLong()),
                    types.list(hotel.id).map {
                        CheckinRoomTypeResult(
                            it.id,
                            it.name,
                            it.maxAdult,
                            it.maxChildren,
                            counts?.let { available ->
                                available[it.id]?.coerceAtLeast(0)
                                    ?: 0
                            },
                        )
                    },
                    hotel.native,
                )
            }
        }
}
