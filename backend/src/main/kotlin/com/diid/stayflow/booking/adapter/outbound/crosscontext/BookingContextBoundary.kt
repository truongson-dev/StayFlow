package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.analytic.application.result.AnalyticOperationException
import com.diid.stayflow.billing.application.result.BillingOperationException
import com.diid.stayflow.booking.application.result.BookingOperationException
import com.diid.stayflow.booking.application.result.BookingOperationFailureKind
import com.diid.stayflow.booking.application.result.ReservationOperationException
import com.diid.stayflow.guest.application.result.GuestOperationException
import com.diid.stayflow.inventory.application.result.InventoryOperationException
import com.diid.stayflow.pricing.application.result.PricingOperationException
import com.diid.stayflow.task.application.result.TaskOperationException

/**
 * Public failures of guest, pricing, billing, reservation, task, inventory and analytic keep their stable code and params (e.g. `PRICING_VOUCHER_EXPIRED`,
 * `BILLING_FOLIO_CLOSED`); any other provider failure is `BOOKING_UNAVAILABLE`.
 */
internal fun <T> bookingContext(block: () -> T): T =
    try {
        block()
    } catch (failure: BookingOperationException) {
        throw failure
    } catch (failure: PricingOperationException) {
        throw foreign(failure.code, failure.kind.name, failure.params)
    } catch (failure: BillingOperationException) {
        throw foreign(failure.code, failure.kind.name, failure.params)
    } catch (failure: GuestOperationException) {
        throw foreign(failure.code, failure.kind.name, failure.params)
    } catch (failure: ReservationOperationException) {
        throw foreign(failure.code, failure.kind.name, failure.params)
    } catch (failure: TaskOperationException) {
        throw foreign(failure.code, failure.kind.name, failure.params)
    } catch (failure: InventoryOperationException) {
        throw foreign(failure.code, failure.kind.name, failure.params)
    } catch (failure: AnalyticOperationException) {
        throw foreign(failure.code, failure.kind.name, failure.params)
    } catch (failure: RuntimeException) {
        throw BookingOperationException("BOOKING_UNAVAILABLE", BookingOperationFailureKind.UNAVAILABLE, "Required context is unavailable")
    }

private fun foreign(
    code: String,
    kind: String,
    params: Map<String, Any>,
) = BookingOperationException(
    code,
    BookingOperationFailureKind.entries.firstOrNull { it.name == kind } ?: BookingOperationFailureKind.CONFLICT,
    "Booking step failed: $code",
    params,
)
