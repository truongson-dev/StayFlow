package com.diid.stayflow.property.domain

import com.diid.stayflow.property.domain.exception.PropertyFailure
import com.diid.stayflow.property.domain.exception.PropertyFailureKind
import com.diid.stayflow.property.domain.model.Accommodation
import com.diid.stayflow.property.domain.model.PmsCatalogCurrency
import com.diid.stayflow.property.domain.model.PmsCatalogSync
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant

class AccommodationPmsModeTest {
    private val now = Instant.parse("2026-09-06T12:00:00Z")

    private fun hotel(timeZone: String = Accommodation.DEFAULT_TIME_ZONE) =
        Accommodation.create("hotel", "owner", "Hotel", "H", "hotel", null, null, null, now = now, agencyId = "agency", timeZone = timeZone)

    private fun failure(block: () -> Unit) = assertThrows(PropertyFailure::class.java) { block() }

    @Test fun `new accommodation defaults to Ho Chi Minh time and runs StayFlow natively`() {
        val created = hotel()
        assertEquals("Asia/Ho_Chi_Minh", created.timeZone)
        assertEquals("StayFlow", created.pmsProfileId)
        assertTrue(created.native)
        assertTrue(
            Accommodation.rehydrate("hotel", "owner", "Hotel", "H", "hotel", null, null, null, "active", null, now, now).native,
        )
    }

    @Test fun `time zone accepts IANA regions and rejects offsets abbreviations and unknown names`() {
        for (zone in listOf("Asia/Bangkok", "Europe/Paris", "America/New_York", "UTC")) {
            assertEquals(zone, hotel(zone).timeZone)
            assertEquals(zone, hotel().changeDetails("Hotel", "H", "hotel", null, null, null, now, zone).timeZone)
        }
        for (zone in listOf("", "+07:00", "GMT+7", "ICT", "asia/ho_chi_minh", "Asia/Hanoi", "Mars/Olympus")) {
            val create = failure { hotel(zone) }
            assertEquals(PropertyFailureKind.INVALID_INPUT, create.kind)
            assertEquals("PROPERTY_INVALID_INPUT", create.code)
            assertEquals(mapOf("field" to "timeZone"), create.params)
            val update = failure { hotel().changeDetails("Hotel", "H", "hotel", null, null, null, now, zone) }
            assertEquals(mapOf("field" to "timeZone"), update.params)
        }
    }

    @Test fun `detail changes keep the stored zone and profile unless a zone is given`() {
        val selected = hotel("Asia/Bangkok").selectPmsProfile("EXTERNAL", now)
        val changed = selected.changeDetails("Renamed", "H", "hotel", null, null, null, now.plusSeconds(1))
        assertEquals("Asia/Bangkok", changed.timeZone)
        assertEquals("EXTERNAL", changed.pmsProfileId)
        assertEquals("EXTERNAL", changed.assignAgency("other", now).pmsProfileId)
        assertEquals("suspended", changed.changeAvailability(true, now).status)
        assertEquals("Asia/Bangkok", changed.changeAvailability(true, now).timeZone)
    }

    @Test fun `an external hotel's catalog sync is stamped without touching its details`() {
        val external = hotel().selectPmsProfile("EXTERNAL", now)
        val later = now.plusSeconds(60)
        val synced = external.syncPmsCatalog(PmsCatalogCurrency.OTHER, later)
        assertEquals(PmsCatalogSync(later, PmsCatalogCurrency.OTHER), synced.pmsCatalogSync)
        assertEquals(external.updatedAt, synced.updatedAt)
        // Every later change of the hotel keeps the last sync; only another sync replaces it.
        assertEquals(synced.pmsCatalogSync, synced.changeDetails("Renamed", "H", "hotel", null, null, null, later).pmsCatalogSync)
        assertEquals(PmsCatalogCurrency.VND, synced.syncPmsCatalog(PmsCatalogCurrency.VND, later).pmsCatalogSync?.currency)
        assertEquals("PROPERTY_PMS_MODE_NATIVE", failure { hotel().syncPmsCatalog(PmsCatalogCurrency.VND, later) }.code)
        assertEquals(PmsCatalogCurrency.UNKNOWN, PmsCatalogCurrency.of(null))
        assertEquals(PmsCatalogCurrency.OTHER, PmsCatalogCurrency.of("OTHER"))
        listOf("", "vnd", "EUR").forEach { assertEquals(mapOf("field" to "currency"), failure { PmsCatalogCurrency.of(it) }.params, it) }
    }

    @Test fun `PMS profile selection moves between native and external modes`() {
        val later = now.plusSeconds(5)
        val external = hotel().selectPmsProfile("EXTERNAL", later)
        assertFalse(external.native)
        assertEquals("EXTERNAL", external.pmsProfileId)
        assertEquals(later, external.updatedAt)
        assertTrue(hotel().leavesNativePms("EXTERNAL"))
        assertFalse(hotel().leavesNativePms("StayFlow"))
        assertFalse(external.leavesNativePms("EXTERNAL"))
        val native = external.selectPmsProfile("StayFlow", later)
        assertTrue(native.native)
        assertEquals("StayFlow", native.pmsProfileId)
    }

    @Test fun `PMS profile selection rejects unchanged blank and deleted states`() {
        val unchanged = failure { hotel().selectPmsProfile("StayFlow", now) }
        assertEquals(PropertyFailureKind.CONFLICT, unchanged.kind)
        assertEquals("PROPERTY_ACCOMMODATION_STATE_UNCHANGED", unchanged.code)
        assertEquals(
            "PROPERTY_ACCOMMODATION_STATE_UNCHANGED",
            failure { hotel().selectPmsProfile("EXTERNAL", now).selectPmsProfile("EXTERNAL", now) }.code,
        )
        assertEquals(PropertyFailureKind.INVALID_INPUT, failure { hotel().selectPmsProfile(" ", now) }.kind)
        listOf("KiotViet", "KhachSanSo", "stayflow", "external").forEach { unknown ->
            val refused = failure { hotel().selectPmsProfile(unknown, now) }
            assertEquals(PropertyFailureKind.INVALID_INPUT, refused.kind, unknown)
            assertEquals(mapOf("field" to "pmsProfileId"), refused.params, unknown)
        }
        val deleted =
            Accommodation.rehydrate("hotel", "owner", "Hotel", "H", "hotel", null, null, null, "active", now, now, now, "agency")
        assertEquals("PROPERTY_ACCOMMODATION_DELETED", failure { deleted.selectPmsProfile("StayFlow", now) }.code)
    }
}
