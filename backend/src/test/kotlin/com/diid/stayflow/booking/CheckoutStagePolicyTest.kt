package com.diid.stayflow.booking

import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.model.CheckoutStage
import com.diid.stayflow.booking.domain.service.CheckoutStagePolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

class CheckoutStagePolicyTest {
    private val policy = CheckoutStagePolicy()

    @Test fun `unstarted and ended stays have no checkout stage`() {
        assertNull(policy.stage(BookingRoomStatus.IN_HOUSE, false, false, false, true))
        assertNull(policy.stage(BookingRoomStatus.CHECKED_OUT, true, true, true, true))
    }

    @Test fun `inspection takes priority while any required result is missing`() {
        assertEquals(CheckoutStage.AWAITING_INSPECTION, policy.stage(BookingRoomStatus.IN_HOUSE, true, true, true, true))
    }

    @Test fun `only recorded charges and a payment requirement wait for payment`() {
        assertEquals(CheckoutStage.AWAITING_PAYMENT, policy.stage(BookingRoomStatus.IN_HOUSE, true, false, true, true))
        assertEquals(CheckoutStage.IN_PROGRESS, policy.stage(BookingRoomStatus.IN_HOUSE, true, false, false, true))
        assertEquals(CheckoutStage.IN_PROGRESS, policy.stage(BookingRoomStatus.IN_HOUSE, true, false, true, false))
    }
}
