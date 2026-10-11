package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.command.CheckInPersonInput
import com.diid.stayflow.booking.application.port.outbound.BookingStayGuests
import com.diid.stayflow.booking.application.port.outbound.DeclaredGroup
import com.diid.stayflow.booking.application.port.outbound.DeclaredPerson
import com.diid.stayflow.booking.application.port.outbound.StayPerson
import com.diid.stayflow.booking.application.port.outbound.StayPersonData
import com.diid.stayflow.booking.domain.exception.invalidField
import com.diid.stayflow.booking.domain.model.AgeGroup

/** Shared reception validation for booked arrivals and native walk-ins. */
class ReceptionPeople(
    private val guests: BookingStayGuests,
) {
    /** Shape checks before any lookup; guest validates the personal fields themselves. */
    fun entries(people: List<CheckInPersonInput>?): List<CheckInPersonInput> {
        if (people.isNullOrEmpty() || people.size > MAX_PEOPLE) invalidField("people", "A room checks in 1 to $MAX_PEOPLE people")
        people.forEachIndexed { index, person ->
            val identityId = person.identityId?.trim()?.takeIf { it.isNotEmpty() }
            val typed =
                listOf(
                    person.fullName,
                    person.dateOfBirth,
                    person.gender,
                    person.nationality,
                    person.documentType,
                    person.documentNumber,
                    person.phone,
                    person.email,
                    person.address,
                    person.ageGroup,
                    person.stayPurpose,
                    person.stayPurposeDetail,
                ).any { it != null }
            if (identityId != null && typed) invalidField("people[$index]", "Send identityId alone or the person's data")
            if (identityId == null && person.ageGroup == null) invalidField("people[$index].ageGroup", "ageGroup is required")
            if (identityId == null && AgeGroup.entries.none { it.name == person.ageGroup }) {
                invalidField("people[$index].ageGroup", "ageGroup must be ADULT or CHILD")
            }
        }
        return people.map {
            it.copy(
                identityId = it.identityId?.trim()?.takeIf(String::isNotEmpty),
                guestId = it.guestId?.trim()?.takeIf(String::isNotEmpty),
            )
        }
    }

    /**
     * Declared people come from the usable groups of [code]; `people[0]` gets a guest profile when it has none. A phone
     * or email of another guest's profile under another name, such as the booker's, never makes them that guest (CI-01).
     * A person who names a `guestId` is that guest profile, which must be one of [bookingGuestIds] (the booking's own
     * guests): the profile is never found again by name. A declared person already known as another profile refuses it.
     */
    fun resolve(
        scope: BookingScope,
        source: String,
        people: List<CheckInPersonInput>,
        code: String?,
        bookingGuestIds: Set<String> = emptySet(),
    ): List<StayPerson> {
        val declared = code?.let { declared(scope, it) }.orEmpty()
        val stayPeople =
            people.mapIndexed { index, input ->
                val role = if (index == 0) REPRESENTATIVE else MEMBER
                val identityId = input.identityId
                val guestId = input.guestId
                if (guestId != null && guestId !in bookingGuestIds) {
                    invalidField("people[$index].guestId", "The guest profile does not belong to this booking")
                }
                if (identityId == null) {
                    StayPerson(role, input.data(), null, guestId, input.ageGroup)
                } else {
                    val person =
                        declared[identityId]
                            ?: invalidField("people[$index].identityId", "The identity is not declared in the check-in group")
                    val data = person.person ?: invalidField("people[$index].identityId", "The identity was purged")
                    if (guestId != null && person.guestId != null && person.guestId != guestId) {
                        invalidField("people[$index].guestId", "The declared person is already another guest profile")
                    }
                    StayPerson(if (index == 0) REPRESENTATIVE else person.role, data, identityId, guestId ?: person.guestId, null)
                }
            }
        val primary = stayPeople.first()
        if (primary.guestId != null) return stayPeople
        val fullName =
            primary.person.fullName
                ?.trim()
                ?.takeIf { it.isNotEmpty() } ?: invalidField("people[0].fullName", "fullName is required")
        val guestId =
            guests.ensureProfile(
                scope.id,
                fullName,
                primary.person.phone
                    ?.trim()
                    ?.takeIf { it.isNotEmpty() },
                primary.person.email
                    ?.trim()
                    ?.takeIf { it.isNotEmpty() },
                primary.person.nationality
                    ?.trim()
                    ?.takeIf { it.isNotEmpty() },
                source,
                "people[0]",
            )
        return listOf(primary.copy(guestId = guestId)) + stayPeople.drop(1)
    }

    /** Only unexpired submitted declarations can supply people. */
    private fun declared(
        scope: BookingScope,
        code: String,
    ): Map<String, DeclaredPerson> {
        val groups = guests.declaredGroups(scope.id, code) ?: invalidField("checkinGroupCode", "Check-in group not found")
        if (!groups.first().usable(scope.now)) invalidField("checkinGroupCode", "The check-in group is closed")
        return groups
            .filter { it.usable(scope.now) }
            .flatMap { it.people }
            .associateBy { it.identityId }
    }

    /** BPMN-04: the usable declarations of [code] that supplied a person of this room. */
    fun bound(
        scope: BookingScope,
        code: String?,
        people: List<StayPerson>,
    ): List<DeclaredGroup> {
        val ids = people.mapNotNull { it.identityId }.toSet()
        return code
            ?.let { guests.declaredGroups(scope.id, it) }
            .orEmpty()
            .filter { group -> group.usable(scope.now) && group.people.any { it.identityId in ids } }
    }

    private fun CheckInPersonInput.data() =
        StayPersonData(
            fullName,
            dateOfBirth,
            documentType,
            documentNumber,
            phone,
            email,
            address,
            null,
            gender,
            nationality,
            stayPurpose,
            stayPurposeDetail,
        )

    private companion object {
        const val MAX_PEOPLE = 20
        const val REPRESENTATIVE = "REPRESENTATIVE"
        const val MEMBER = "MEMBER"
    }
}
