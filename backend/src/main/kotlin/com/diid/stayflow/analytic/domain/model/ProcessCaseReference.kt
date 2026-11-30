package com.diid.stayflow.analytic.domain.model

import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.exception.analyticRequire

/** What a case that a screen opens is about. The attribute is the name every event of the case family already uses. */
enum class ProcessCaseReferenceType(
    val attribute: String,
    /** A record of the booking context, which has to exist in the accommodation the case is opened in. */
    val booked: Boolean = false,
) {
    BOOKING("booking_id", booked = true),
    RESERVATION("reservation_id", booked = true),
    BOOKING_ROOM("booking_room_id", booked = true),

    /**
     * An arrival whose screen opened before the receptionist chose a declaration code, a manual entry or a walk-in; its id
     * is the accommodation. The first check-in commit binds it to what that commit is about.
     */
    ARRIVAL("arrival_accommodation_id"),

    /** An arrival that came with a guest declaration code, whatever bookings and rooms it ends up in. */
    CHECKIN_GROUP("checkin_group_id"),
    ;

    companion object {
        fun parse(value: String): ProcessCaseReferenceType {
            val type = entries.firstOrNull { it.name == value }
            analyticRequire(type != null, AnalyticFailureKind.INVALID_INPUT, "Unknown process case subject type")
            return type!!
        }
    }
}

/**
 * The booking, reservation, booking room or not-yet-booked walk-in arrival a case is opened for; StayFlow keeps it on the
 * start event. That the [ProcessCaseReferenceType.booked] ones exist is checked when a screen opens the case.
 */
data class ProcessCaseReference(
    val type: ProcessCaseReferenceType,
    val id: String,
) {
    init {
        analyticRequire(
            id.isNotBlank() && id.length <= MAX_ID_LENGTH,
            AnalyticFailureKind.INVALID_INPUT,
            "Process case subject ID is required",
        )
    }

    fun attributes(): Map<String, Any?> = mapOf(type.attribute to id)

    companion object {
        private const val MAX_ID_LENGTH = 64

        /** The attribute of a commit's events that lists the bookings it checked rooms into. */
        const val BOOKING_IDS = "booking_ids"

        /** The attribute of a commit's events that lists the declaration groups that supplied the people it checked in. */
        const val CHECKIN_GROUP_IDS = "checkin_group_ids"

        /** Every subject that the [attributes] of a case's opening event name. */
        fun named(attributes: Map<String, Any?>): List<ProcessCaseReference> =
            ProcessCaseReferenceType.entries.mapNotNull { type ->
                (attributes[type.attribute] as? String)?.takeIf { it.isNotBlank() }?.let { ProcessCaseReference(type, it) }
            }

        /** The bookings that a commit's events [attributes] name. */
        fun bookings(attributes: Map<String, Any?>): List<ProcessCaseReference> =
            ids(attributes, BOOKING_IDS).map { ProcessCaseReference(ProcessCaseReferenceType.BOOKING, it) }

        /** The check-in groups, the declaration codes, that supplied the people a commit's events [attributes] name. */
        fun groups(attributes: Map<String, Any?>): List<ProcessCaseReference> =
            ids(attributes, CHECKIN_GROUP_IDS).map { ProcessCaseReference(ProcessCaseReferenceType.CHECKIN_GROUP, it) }

        private fun ids(
            attributes: Map<String, Any?>,
            name: String,
        ) = (attributes[name] as? List<*>).orEmpty().filterIsInstance<String>()

        /**
         * What the case of these events [attributes], oldest first, follows: what its opening event names. An arrival is
         * followed by nothing, so `null`, until its first commit binds it: to the declaration groups that commit's
         * people came from, or, for a manual entry, to its bookings. A commit matches a case when it shares one of what
         * the case follows.
         */
        fun followed(attributes: List<Map<String, Any?>>): List<ProcessCaseReference>? {
            val opened = named(attributes.first())
            if (opened.none { it.type == ProcessCaseReferenceType.ARRIVAL }) return opened
            return attributes
                .drop(1)
                .firstNotNullOfOrNull { (groups(it) + bookings(it)).takeIf { bound -> bound.isNotEmpty() } }
                ?.let { bound -> bound.filter { it.type == ProcessCaseReferenceType.CHECKIN_GROUP }.ifEmpty { bound } }
        }
    }
}
