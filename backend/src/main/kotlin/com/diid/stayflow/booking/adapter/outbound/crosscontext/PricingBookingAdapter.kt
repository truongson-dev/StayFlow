package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.outbound.BookingPricing
import com.diid.stayflow.booking.application.port.outbound.QuoteRoomRequest
import com.diid.stayflow.booking.application.port.outbound.QuotedRoom
import com.diid.stayflow.booking.application.port.outbound.StayQuote
import com.diid.stayflow.booking.domain.model.PricedDate
import com.diid.stayflow.pricing.application.command.RedeemVoucherCommand
import com.diid.stayflow.pricing.application.command.ReleaseVoucherCommand
import com.diid.stayflow.pricing.application.port.inbound.QuoteStayUseCase
import com.diid.stayflow.pricing.application.port.inbound.RedeemVoucherUseCase
import com.diid.stayflow.pricing.application.port.inbound.ReleaseVoucherUseCase
import com.diid.stayflow.pricing.application.query.QuoteStayQuery
import com.diid.stayflow.pricing.application.query.StayRoomQuery
import java.time.Instant

/** Pricing's system ports; they join the booking transaction. */
class PricingBookingAdapter(
    private val quote: QuoteStayUseCase,
    private val redeem: RedeemVoucherUseCase,
    private val release: ReleaseVoucherUseCase,
) : BookingPricing {
    override fun quote(
        accommodationId: String,
        checkIn: Instant,
        checkOut: Instant,
        rooms: List<QuoteRoomRequest>,
        voucherCode: String?,
        bookingId: String?,
        givenUp: Long,
    ): StayQuote =
        bookingContext {
            val result =
                quote.execute(
                    QuoteStayQuery(
                        accommodationId,
                        checkIn,
                        checkOut,
                        rooms.map { StayRoomQuery(it.roomTypeId, it.ratePlan, it.pricedUntil) },
                        voucherCode,
                        bookingId,
                        givenUp,
                    ),
                )
            StayQuote(
                result.rooms.map { room ->
                    QuotedRoom(
                        room.roomTypeId,
                        room.ratePlan,
                        room.baseAmount,
                        room.roomTotal,
                        room.dates.map { PricedDate(it.date, it.amount) },
                    )
                },
                result.subtotal,
                result.discount,
                result.voucherCode,
            )
        }

    override fun redeem(
        accommodationId: String,
        bookingId: String,
        code: String,
        subtotal: Long,
        givenUp: Long,
    ): Long = bookingContext { redeem.execute(RedeemVoucherCommand(accommodationId, bookingId, code, subtotal, givenUp)).discount }

    override fun release(
        accommodationId: String,
        bookingId: String,
    ) {
        bookingContext { release.execute(ReleaseVoucherCommand(accommodationId, bookingId)) }
    }
}
