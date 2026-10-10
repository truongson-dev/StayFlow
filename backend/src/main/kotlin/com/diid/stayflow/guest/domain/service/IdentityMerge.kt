package com.diid.stayflow.guest.domain.service

import com.diid.stayflow.guest.domain.exception.guestConflict
import com.diid.stayflow.guest.domain.model.IdentityRole
import com.diid.stayflow.guest.domain.model.Person
import com.diid.stayflow.guest.domain.model.PersonalData
import java.util.Locale

/**
 * Collapses people who present the same document (dioperator `CheckinIdentityKeys`): blank fields take the
 * other entry's value, two different values raise `GUEST_DUPLICATE_IDENTITY`. People without a document never merge.
 */
class IdentityMerge {
    data class Result(
        val people: List<Person>,
        /** For every input position, the index of the merged person it became. */
        val positions: List<Int>,
    )

    fun merge(people: List<Person>): Result {
        val merged = mutableListOf<Person>()
        val byKey = mutableMapOf<Any, Int>()
        val positions =
            people.map { person ->
                val key = person.documentKey
                val existing = key?.let(byKey::get)
                if (existing == null) {
                    merged += person
                    if (key != null) byKey[key] = merged.lastIndex
                    merged.lastIndex
                } else {
                    merged[existing] = combine(merged[existing], person)
                    existing
                }
            }
        return Result(merged, positions)
    }

    private fun combine(
        first: Person,
        second: Person,
    ): Person {
        val a = first.data
        val b = second.data
        return Person(
            if (IdentityRole.REPRESENTATIVE in setOf(first.role, second.role)) IdentityRole.REPRESENTATIVE else first.role,
            requireNotNull(field("ageGroup", first.ageGroup, second.ageGroup)),
            field("gender", first.gender, second.gender),
            field("nationality", first.nationality, second.nationality),
            PersonalData(
                requireNotNull(field("fullName", a.fullName, b.fullName)),
                requireNotNull(field("dateOfBirth", a.dateOfBirth, b.dateOfBirth)),
                a.documentType,
                a.documentNumber,
                field("phone", a.phone, b.phone),
                field("email", a.email, b.email),
                requireNotNull(field("address", a.address, b.address)),
                field("relation", a.relation, b.relation),
                field("stayPurpose", a.stayPurpose, b.stayPurpose),
                field("stayPurposeDetail", a.stayPurposeDetail, b.stayPurposeDetail),
            ),
        )
    }

    private fun <T> field(
        name: String,
        first: T?,
        second: T?,
    ): T? {
        if (first == null) return second
        if (second == null || comparable(first) == comparable(second)) return first
        guestConflict(
            "GUEST_DUPLICATE_IDENTITY",
            "Two entries share a document but disagree on $name",
            mapOf("conflictField" to name),
        )
    }

    private fun comparable(value: Any): String = (GuestProfileRules.text(value.toString()) ?: "").lowercase(Locale.ROOT)
}
