package com.diid.stayflow.property.application.port.outbound

import com.diid.stayflow.property.domain.model.PropertyActor
import com.diid.stayflow.property.domain.model.RoomWithdrawal

interface PropertyIdentity {
    fun current(): PropertyActor
}

interface PropertyAuthorization {
    fun requireCapability(
        actor: PropertyActor,
        accommodationId: String?,
        capability: PropertyCapability,
        lock: Boolean = false,
    )

    /** Whether the actor holds the capability for the accommodation; a refusal is `false`, never a failure. */
    fun allows(
        actor: PropertyActor,
        accommodationId: String,
        capability: PropertyCapability,
    ): Boolean
}

/** A rejected once-per-login verification names why so the caller can tell "prove first" from "wrong code". */
data class PropertyVerificationOutcome(
    val accepted: Boolean,
    val failureCode: String = "ACTION_VERIFICATION_FAILED",
)

interface PropertyActionVerification {
    fun request(
        actor: PropertyActor,
        material: PropertyVerificationAction,
    ): String

    fun consume(
        actor: PropertyActor,
        material: PropertyVerificationAction,
        challengeId: String,
        code: String,
    ): Boolean

    /** Room reactivation challenge bound to the caller's login; the OTP is required once per login. */
    fun requestActivate(
        actor: PropertyActor,
        material: PropertyVerificationAction,
    ): String

    /** Missing proof passes when the current login already verified activation, else ACTION_VERIFICATION_REQUIRED. */
    fun verifyActivate(
        actor: PropertyActor,
        material: PropertyVerificationAction,
        challengeId: String?,
        code: String?,
    ): PropertyVerificationOutcome
}

interface PropertyReservations {
    fun hasUnexpiredReservation(
        roomId: String,
        at: java.time.Instant,
    ): Boolean

    /** Booking's advisory locks of the room and its type; taken before any row lock, as a booking write does (B13). */
    fun lockRoom(
        accommodationId: String,
        roomId: String,
    )

    /** What keeps the room from leaving its type now (B13); null when Booking does not know the room. */
    fun withdrawal(
        accommodationId: String,
        roomId: String,
    ): RoomWithdrawal?

    /** True while a checked-in booking, an overdue one included, has a guest in the room (CI-07). */
    fun inHouse(
        accommodationId: String,
        roomId: String,
    ): Boolean
}
