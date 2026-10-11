package com.diid.stayflow.billing

import com.diid.stayflow.billing.domain.model.ChargeRef
import com.diid.stayflow.billing.domain.model.ChargeType
import com.diid.stayflow.billing.domain.model.Folio
import com.diid.stayflow.billing.domain.model.FolioCharge
import com.diid.stayflow.billing.domain.service.BookingChargeProvenance
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant

class BookingChargeProvenanceTest {
    private val now = Instant.parse("2026-10-22T00:00:00Z")
    private val folio = Folio.open("folio", "hotel", "booking", now)
    private val scope = BookingChargeProvenance("booking", setOf("native"))

    @Test fun `commercial room replacement owns booked room sources and retains the native companions room`() {
        assertTrue(scope.price(line(ChargeType.ROOM, ChargeRef(ChargeRef.BOOKING_ROOM, "booked"))))
        assertFalse(scope.price(line(ChargeType.ROOM, ChargeRef("RESERVATION", "native"), "native")))
    }

    @Test fun `verified foreign consumption cannot be rewritten even when an old line uses a legacy ref type`() {
        assertFalse(scope.price(line(ChargeType.ROOM, ChargeRef(ChargeRef.BOOKING_ROOM, "native"))))
        assertFalse(scope.price(line(ChargeType.ROOM, null, "native")))
    }

    @Test fun `legacy unknown booking refs remain compatible without relabelling native reservation sources`() {
        assertTrue(scope.price(line(ChargeType.ROOM, null)))
        assertTrue(scope.price(line(ChargeType.ROOM, ChargeRef(ChargeRef.BOOKING_ROOM, "legacy-unknown"))))
        assertFalse(scope.price(line(ChargeType.ROOM, ChargeRef("RESERVATION", "unmapped-native"))))
    }

    @Test fun `booking cancellation owns historical booking adjustments but retains explicit shared corrections`() {
        assertTrue(scope.priceAdjustment(line(ChargeType.ADJUSTMENT, null)))
        assertFalse(scope.priceAdjustment(line(ChargeType.ADJUSTMENT, ChargeRef(ChargeRef.FOLIO_ADJUSTMENT, "correction"))))
        assertFalse(scope.priceAdjustment(line(ChargeType.ADJUSTMENT, null, "native")))
    }

    @Test fun `booking late fee replacement does not include the native companions fee with the same ref type`() {
        assertTrue(scope.lateSurcharge(line(ChargeType.SURCHARGE, ChargeRef(ChargeRef.LATE_CHECK_OUT, "booked"))))
        assertFalse(scope.lateSurcharge(line(ChargeType.SURCHARGE, ChargeRef(ChargeRef.LATE_CHECK_OUT, "native"), "native")))
    }

    @Test fun `checkout generation detaches only this bookings extras and keeps native consumed extras intact`() {
        assertTrue(scope.checkoutExtra(line(ChargeType.EXTRA, ChargeRef(ChargeRef.CHECKOUT_EXTRA, "booking:1"))))
        assertFalse(scope.checkoutExtra(line(ChargeType.EXTRA, ChargeRef(ChargeRef.CHECKOUT_EXTRA, "other-booking:1"))))
        assertFalse(scope.checkoutExtra(line(ChargeType.EXTRA, ChargeRef(ChargeRef.ROOM_CHECKOUT_EXTRA, "native:1"), "native")))
    }

    @Test fun `reinstatement and fee waiver act only on commercial cancellation fees and their own waivers`() {
        assertTrue(scope.fee(line(ChargeType.CANCELLATION_FEE, ChargeRef(ChargeRef.CANCELLATION, "booking"))))
        assertFalse(scope.fee(line(ChargeType.CANCELLATION_FEE, ChargeRef(ChargeRef.CANCELLATION, "other-booking"))))
        assertFalse(scope.fee(line(ChargeType.CANCELLATION_FEE, ChargeRef("RESERVATION", "native"), "native")))
        assertTrue(scope.feeWaiver(line(ChargeType.ADJUSTMENT, ChargeRef(ChargeRef.FEE_WAIVER, "booked-waiver"))))
        assertFalse(scope.feeWaiver(line(ChargeType.ADJUSTMENT, ChargeRef(ChargeRef.FEE_WAIVER, "native-waiver"), "native")))
    }

    @Test fun `commercial discounts do not consume explicitly attributed native financial sources`() {
        assertTrue(scope.price(line(ChargeType.DISCOUNT, null)))
        assertFalse(scope.price(line(ChargeType.DISCOUNT, null, "native")))
    }

    private fun line(
        type: ChargeType,
        ref: ChargeRef?,
        origin: String = "own-room",
    ): FolioCharge =
        FolioCharge.post(
            "line",
            folio,
            type,
            "Source",
            1,
            if (type == ChargeType.DISCOUNT || ref?.type == ChargeRef.FEE_WAIVER) -100 else 100,
            if (type == ChargeType.CANCELLATION_FEE || ref?.type == ChargeRef.FEE_WAIVER) null else 8,
            ref,
            null,
            now,
            origin,
        )
}
