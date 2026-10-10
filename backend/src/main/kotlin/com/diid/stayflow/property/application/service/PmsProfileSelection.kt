package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.command.PmsProfileCommand
import com.diid.stayflow.property.application.port.outbound.PropertyCapability
import com.diid.stayflow.property.application.port.outbound.PropertyNativeMoney
import com.diid.stayflow.property.domain.exception.PropertyFailure
import com.diid.stayflow.property.domain.exception.PropertyFailureKind
import com.diid.stayflow.property.domain.exception.conflict
import com.diid.stayflow.property.domain.exception.invalid
import com.diid.stayflow.property.domain.model.Accommodation
import com.diid.stayflow.property.domain.model.NativePmsHolds
import com.diid.stayflow.property.domain.model.PropertyActor
import java.time.Clock

/**
 * Shared checks for requesting and applying a PMS profile change; both run before any OTP is issued or consumed.
 * Like suspend/resume, only the tenant administrator (or its Agency) may switch the PMS mode because it moves money flows.
 */
class PmsProfileSelection(
    private val access: PropertyAccess,
    private val money: PropertyNativeMoney,
    private val clock: Clock,
) {
    fun require(
        command: PmsProfileCommand,
        lock: Boolean = false,
    ): Accommodation {
        val accommodation = authorize(command.actor, command.accommodationId, lock)
        val profileId = profileId(command)
        if (profileId !in Accommodation.PMS_PROFILE_IDS) {
            throw PropertyFailure("PROPERTY_PMS_PROFILE_NOT_FOUND", PropertyFailureKind.NOT_FOUND, "PMS profile not found")
        }
        // An external-PMS hotel touches no money in StayFlow, so native mode is left only once StayFlow holds none (I10, T11b).
        if (accommodation.leavesNativePms(profileId)) {
            val holds = holdsOf(accommodation.id)
            if (!holds.clear) {
                conflict(
                    "Settle what StayFlow still holds before leaving native StayFlow mode",
                    "PROPERTY_PMS_NATIVE_MONEY_OPEN",
                    params(holds),
                )
            }
        }
        return accommodation
    }

    /**
     * What blocks leaving native mode, for whoever may switch it: the same guard and the same facts as [require], so the
     * list the owner is shown is the list the switch checks.
     */
    fun holds(
        actor: PropertyActor,
        accommodationId: String,
    ): NativePmsHolds {
        authorize(actor, accommodationId, false)
        return holdsOf(accommodationId)
    }

    fun apply(
        command: PmsProfileCommand,
        accommodation: Accommodation,
    ) = accommodation.selectPmsProfile(profileId(command), clock.instant())

    private fun authorize(
        actor: PropertyActor,
        accommodationId: String,
        lock: Boolean,
    ): Accommodation {
        access.tenantAdministrator(actor, accommodationId)
        return access.require(actor, accommodationId, PropertyCapability.PMS_SYNC_ONBOARD, lock)
    }

    private fun holdsOf(accommodationId: String) = NativePmsHolds.of(money.facts(accommodationId))

    /** Flat counts only (the error envelope carries scalars); each is how many items the owner settles first. */
    private fun params(holds: NativePmsHolds): Map<String, Any> =
        mapOf(
            "inHouseCount" to holds.inHouse.size,
            "awaitingBookingCount" to holds.pendingBookings.size,
            "depositCount" to holds.deposits.size,
            "openBalanceCount" to holds.balances.size,
            "openCashShiftCount" to if (holds.openCashShift == null) 0 else 1,
            "debtCount" to holds.debts.size,
        )

    /** No PMS chosen means StayFlow (owner decision 2026-10-28), so clearing the profile is not a mode change. */
    private fun profileId(command: PmsProfileCommand): String {
        val id = command.profileId
        if (id.isNullOrBlank()) invalid("A PMS profile identifier is required", params = mapOf("field" to "profileId"))
        return id
    }
}
