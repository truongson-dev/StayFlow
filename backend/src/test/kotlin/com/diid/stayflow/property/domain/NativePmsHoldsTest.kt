package com.diid.stayflow.property.domain

import com.diid.stayflow.property.domain.model.AwaitingBookingFact
import com.diid.stayflow.property.domain.model.HeldDeposit
import com.diid.stayflow.property.domain.model.InHouseDue
import com.diid.stayflow.property.domain.model.NativeMoneyFacts
import com.diid.stayflow.property.domain.model.NativePmsHolds
import com.diid.stayflow.property.domain.model.OpenBalance
import com.diid.stayflow.property.domain.model.OpenCashShiftHold
import com.diid.stayflow.property.domain.model.OpenFolioFact
import com.diid.stayflow.property.domain.model.PendingBooking
import com.diid.stayflow.property.domain.model.PricedStayFact
import com.diid.stayflow.property.domain.model.UnsettledDebt
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.LocalDate

/** Decision T11b: what StayFlow still holds decides whether a hotel may leave native mode. */
class NativePmsHoldsTest {
    private fun facts(
        inHouse: List<PricedStayFact> = emptyList(),
        awaiting: List<AwaitingBookingFact> = emptyList(),
        folios: List<OpenFolioFact> = emptyList(),
        shift: OpenCashShiftHold? = null,
        debts: List<UnsettledDebt> = emptyList(),
    ) = NativeMoneyFacts(inHouse, awaiting, folios, shift, debts)

    @Test fun `nothing held lets the hotel leave native mode`() {
        assertTrue(NativePmsHolds.of(facts()).clear)
        // A settled folio of a booking that is over holds nothing.
        assertTrue(NativePmsHolds.of(facts(folios = listOf(OpenFolioFact("folio", "done", emptyList(), 500, 0)))).clear)
    }

    @Test fun `a booking awaiting arrival holds with no money at all, with or without an unpaid folio`() {
        val awaiting = listOf(AwaitingBookingFact("plain", "BK26-0001"), AwaitingBookingFact("unpaid", "BK26-0002"))
        // An unpaid booking's open folio holds no money yet: it is charged at its stay, so it is one line, not two.
        val unpaid = OpenFolioFact("folio", "unpaid", emptyList(), 0, 500)
        val holds = NativePmsHolds.of(facts(awaiting = awaiting, folios = listOf(unpaid)))
        assertFalse(holds.clear)
        assertEquals(listOf(PendingBooking("plain", "BK26-0001"), PendingBooking("unpaid", "BK26-0002")), holds.pendingBookings)
        assertTrue(holds.deposits.isEmpty())
        assertTrue(holds.balances.isEmpty())
    }

    @Test fun `rooms on one folio are one line with that folio's balance, a fully paid stay included`() {
        val holds =
            NativePmsHolds.of(
                facts(
                    inHouse =
                        listOf(
                            PricedStayFact("stay-1", "room-1", "booking"),
                            PricedStayFact("stay-2", "room-2", "booking"),
                            PricedStayFact("walk-a", "room-3", null),
                            PricedStayFact("walk-b", "room-4", null),
                            PricedStayFact("walk-paid", "room-5", null),
                        ),
                    folios =
                        listOf(
                            OpenFolioFact("folio-booking", "booking", emptyList(), 100, 400),
                            OpenFolioFact("folio-shared", null, listOf("walk-a", "walk-b"), 0, 900),
                            OpenFolioFact("folio-paid", null, listOf("walk-paid"), 300, 0),
                        ),
                ),
            )
        assertFalse(holds.clear)
        assertEquals(
            listOf(
                InHouseDue(listOf("room-1", "room-2"), listOf("stay-1", "stay-2"), "booking", 400, "folio-booking"),
                InHouseDue(listOf("room-3", "room-4"), listOf("walk-a", "walk-b"), null, 900, "folio-shared"),
                InHouseDue(listOf("room-5"), listOf("walk-paid"), null, 0, "folio-paid"),
            ),
            holds.inHouse,
        )
    }

    @Test fun `a priced stay without an open folio still holds, with nothing to collect shown`() {
        val holds = NativePmsHolds.of(facts(inHouse = listOf(PricedStayFact("stay", "room", null))))
        assertEquals(listOf(InHouseDue(listOf("room"), listOf("stay"), null, null, null)), holds.inHouse)
    }

    @Test fun `a booking awaiting arrival with money is a deposit, one without is pending, and shift and debts always hold`() {
        val shift = OpenCashShiftHold("shift", LocalDate.parse("2026-09-06"), 1)
        val debt = UnsettledDebt("debt", "AR26-0001", "AR", "Debtor", 100)
        val holds =
            NativePmsHolds.of(
                facts(
                    awaiting = listOf(AwaitingBookingFact("paid", "BK26-0001"), AwaitingBookingFact("unpaid", "BK26-0002")),
                    folios =
                        listOf(
                            OpenFolioFact("folio-paid", "paid", emptyList(), 200, -200),
                            OpenFolioFact("folio-unpaid", "unpaid", emptyList(), 0, 0),
                        ),
                    shift = shift,
                    debts = listOf(debt),
                ),
            )
        assertEquals(listOf(HeldDeposit("paid", "BK26-0001", 200)), holds.deposits)
        assertEquals(listOf(PendingBooking("unpaid", "BK26-0002")), holds.pendingBookings)
        assertEquals(shift, holds.openCashShift)
        assertEquals(listOf(debt), holds.debts)
        assertTrue(holds.inHouse.isEmpty())
        // Each folio is listed once: the deposit line already shows the paid booking's.
        assertTrue(holds.balances.isEmpty())
    }

    @Test fun `any other folio still owing or owed money holds, whatever became of its booking`() {
        val holds =
            NativePmsHolds.of(
                facts(
                    folios =
                        listOf(
                            // A cancelled booking's kept deposit to refund, a no-show's unpaid fee, departed walk-ins' due.
                            OpenFolioFact("folio-cancelled", "cancelled", emptyList(), 300, -300),
                            OpenFolioFact("folio-no-show", "no-show", emptyList(), 0, 200),
                            OpenFolioFact("folio-departed", null, listOf("walk-a"), 100, 50),
                            OpenFolioFact("folio-settled", "checked-out", emptyList(), 500, 0),
                        ),
                ),
            )
        assertFalse(holds.clear)
        assertEquals(
            listOf(
                OpenBalance("folio-cancelled", "cancelled", emptyList(), -300),
                OpenBalance("folio-no-show", "no-show", emptyList(), 200),
                OpenBalance("folio-departed", null, listOf("walk-a"), 50),
            ),
            holds.balances,
        )
    }
}
