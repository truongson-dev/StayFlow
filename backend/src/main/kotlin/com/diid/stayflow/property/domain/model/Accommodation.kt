package com.diid.stayflow.property.domain.model

import com.diid.stayflow.property.domain.exception.conflict
import com.diid.stayflow.property.domain.exception.invalid
import java.time.Instant
import java.time.ZoneId

class Accommodation private constructor(
    val id: String,
    val ownerId: String,
    val name: String,
    val code: String,
    val type: String,
    val address: String?,
    val hotline: String?,
    val email: String?,
    val status: String = "active",
    val deletedAt: Instant? = null,
    val createdAt: Instant,
    val updatedAt: Instant,
    val agencyId: String? = null,
    val timeZone: String = DEFAULT_TIME_ZONE,
    val pmsProfileId: String = NATIVE_PMS_PROFILE_ID,
    /** The last whole catalog import from the external PMS; null until the first one. */
    val pmsCatalogSync: PmsCatalogSync? = null,
) {
    init {
        if (listOf(
                id,
                ownerId,
                name,
                code,
                type,
            ).any(String::isBlank)
        ) {
            invalid("Accommodation identifiers, name and type must not be blank")
        }
        if (status !in setOf("active", "suspended")) invalid("Unknown accommodation status")
        requireTimeZone(timeZone)
        if (pmsProfileId !in PMS_PROFILE_IDS) invalid("PMS profile must be StayFlow or EXTERNAL", params = mapOf("field" to "pmsProfileId"))
    }

    /**
     * StayFlow itself is the PMS: booking and billing run natively and no browser sync may overwrite room states.
     * It is the default; only a chosen external profile turns it off (owner decision 2026-10-28).
     */
    val native: Boolean get() = isNativePms(pmsProfileId)

    /** Selecting [profileId] ends native mode; checked-in bookings must be checked out first (decision I10). */
    fun leavesNativePms(profileId: String): Boolean = native && !isNativePms(profileId)

    fun changeDetails(
        name: String,
        code: String,
        type: String,
        address: String?,
        hotline: String?,
        email: String?,
        now: Instant,
        timeZone: String = this.timeZone,
    ) = copy(
        name = name,
        code = code,
        type = type,
        address = address,
        hotline = hotline,
        email = email,
        timeZone = timeZone,
        updatedAt = now,
    )

    fun changeAvailability(
        suspended: Boolean,
        now: Instant,
    ): Accommodation {
        val next = if (suspended) "suspended" else "active"
        if (deletedAt != null || status == next) {
            conflict("Accommodation is already in the requested state", "PROPERTY_ACCOMMODATION_STATE_UNCHANGED")
        }
        return copy(status = next, updatedAt = now)
    }

    /** Every accommodation runs exactly one PMS; there is no unselected mode to return to. */
    fun selectPmsProfile(
        profileId: String,
        now: Instant,
    ): Accommodation {
        if (deletedAt != null) conflict("A deleted accommodation cannot change PMS profile", "PROPERTY_ACCOMMODATION_DELETED")
        if (pmsProfileId == profileId) {
            conflict("Accommodation already uses the requested PMS profile", "PROPERTY_ACCOMMODATION_STATE_UNCHANGED")
        }
        return copy(pmsProfileId = profileId, updatedAt = now)
    }

    /**
     * A whole catalog was read from the external PMS and imported at [now], its prices shown in [currency]. The hotel's
     * own details did not change, so [updatedAt] stays.
     */
    fun syncPmsCatalog(
        currency: PmsCatalogCurrency,
        now: Instant,
    ): Accommodation {
        if (native) conflict("Accommodation runs StayFlow as its PMS", "PROPERTY_PMS_MODE_NATIVE")
        return copy(pmsCatalogSync = PmsCatalogSync(now, currency))
    }

    fun assignAgency(
        agencyId: String?,
        now: Instant,
    ): Accommodation {
        if (agencyId != null && agencyId.isBlank()) invalid("Agency identifier must not be blank")
        if (deletedAt != null) conflict("A deleted accommodation cannot be assigned", "PROPERTY_ACCOMMODATION_DELETED")
        return copy(agencyId = agencyId, updatedAt = now)
    }

    private fun copy(
        name: String = this.name,
        code: String = this.code,
        type: String = this.type,
        address: String? = this.address,
        hotline: String? = this.hotline,
        email: String? = this.email,
        status: String = this.status,
        updatedAt: Instant = this.updatedAt,
        agencyId: String? = this.agencyId,
        timeZone: String = this.timeZone,
        pmsProfileId: String = this.pmsProfileId,
        pmsCatalogSync: PmsCatalogSync? = this.pmsCatalogSync,
    ) = Accommodation(
        id,
        ownerId,
        name,
        code,
        type,
        address,
        hotline,
        email,
        status,
        deletedAt,
        createdAt,
        updatedAt,
        agencyId,
        timeZone,
        pmsProfileId,
        pmsCatalogSync,
    )

    private fun state() =
        listOf(
            id,
            ownerId,
            name,
            code,
            type,
            address,
            hotline,
            email,
            status,
            deletedAt,
            createdAt,
            updatedAt,
            agencyId,
            timeZone,
            pmsProfileId,
            pmsCatalogSync,
        )

    override fun equals(other: Any?) = this === other || (other is Accommodation && state() == other.state())

    override fun hashCode() = state().hashCode()

    companion object {
        const val DEFAULT_TIME_ZONE = "Asia/Ho_Chi_Minh"
        const val NATIVE_PMS_PROFILE_ID = "StayFlow"

        /** Rooms are mirrored from a third-party PMS; StayFlow does not know which software it is. */
        const val EXTERNAL_PMS_PROFILE_ID = "EXTERNAL"

        /** The only two PMS modes, mirrored by the accommodations CHECK constraint. */
        val PMS_PROFILE_IDS = setOf(NATIVE_PMS_PROFILE_ID, EXTERNAL_PMS_PROFILE_ID)

        /** The single definition of native mode, shared with the cross-context PMS-mode results. */
        fun isNativePms(profileId: String): Boolean = profileId == NATIVE_PMS_PROFILE_ID

        /** Business dates need a named IANA region; fixed offsets and abbreviations would drift across DST rules. */
        private fun requireTimeZone(value: String) {
            if (value !in ZoneId.getAvailableZoneIds()) {
                invalid("Time zone must be an IANA region identifier", params = mapOf("field" to "timeZone"))
            }
        }

        fun create(
            id: String,
            ownerId: String,
            name: String,
            code: String,
            type: String,
            address: String?,
            hotline: String?,
            email: String?,
            now: Instant,
            agencyId: String,
            timeZone: String = DEFAULT_TIME_ZONE,
        ): Accommodation {
            if (agencyId.isBlank()) invalid("An agency must create the accommodation")
            // A new hotel runs StayFlow natively until its Owner chooses an external PMS.
            return Accommodation(
                id,
                ownerId,
                name,
                code,
                type,
                address,
                hotline,
                email,
                "active",
                null,
                now,
                now,
                agencyId,
                timeZone,
                NATIVE_PMS_PROFILE_ID,
            )
        }

        internal fun rehydrate(
            id: String,
            ownerId: String,
            name: String,
            code: String,
            type: String,
            address: String?,
            hotline: String?,
            email: String?,
            status: String,
            deletedAt: Instant?,
            createdAt: Instant,
            updatedAt: Instant,
            agencyId: String? = null,
            timeZone: String = DEFAULT_TIME_ZONE,
            pmsProfileId: String = NATIVE_PMS_PROFILE_ID,
            pmsCatalogSync: PmsCatalogSync? = null,
        ) = Accommodation(
            id,
            ownerId,
            name,
            code,
            type,
            address,
            hotline,
            email,
            status,
            deletedAt,
            createdAt,
            updatedAt,
            agencyId,
            timeZone,
            pmsProfileId,
            pmsCatalogSync,
        )
    }
}
