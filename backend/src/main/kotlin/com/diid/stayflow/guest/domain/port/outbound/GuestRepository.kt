package com.diid.stayflow.guest.domain.port.outbound

import com.diid.stayflow.guest.domain.model.Guest
import com.diid.stayflow.guest.domain.model.GuestPage
import com.diid.stayflow.guest.domain.model.GuestSearch
import java.time.Instant

interface GuestRepository {
    fun find(
        accommodationId: String,
        id: String,
    ): Guest?

    fun findAll(
        accommodationId: String,
        ids: Collection<String>,
    ): List<Guest>

    fun search(
        accommodationId: String,
        search: GuestSearch,
    ): GuestPage

    fun findByPhone(
        accommodationId: String,
        phone: String,
    ): Guest?

    fun findByEmail(
        accommodationId: String,
        email: String,
    ): Guest?

    /** Serializes profile writes (code allocation, contact uniqueness) per accommodation until commit. */
    fun lockProfiles(accommodationId: String)

    /** Highest `NNNN` among codes starting with [prefix], or null when the year has none yet. */
    fun highestSequence(
        accommodationId: String,
        prefix: String,
    ): Int?

    /** True when the profile's personal data was purged: it can no longer take contact data. */
    fun purged(
        accommodationId: String,
        id: String,
    ): Boolean

    /**
     * Overwrites the profile's contact with [guest]'s (already placeholder) contact, clears its phone and email hashes
     * and marks it `anonymised_at = now`. A profile whose data was deleted is left as it is.
     */
    fun anonymise(
        guest: Guest,
        now: Instant,
    )

    fun insert(guest: Guest)

    fun update(guest: Guest)

    /**
     * Sets [nationality] on a profile that has none; a profile that already has one is left as it is. Contact data is
     * not touched, so this also works on a profile whose personal data was purged.
     */
    fun fillNationality(
        accommodationId: String,
        id: String,
        nationality: String,
        now: Instant,
    )
}
