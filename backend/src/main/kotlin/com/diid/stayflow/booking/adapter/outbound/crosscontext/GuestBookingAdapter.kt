package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.outbound.BookingDebtor
import com.diid.stayflow.booking.application.port.outbound.BookingGuestName
import com.diid.stayflow.booking.application.port.outbound.BookingGuests
import com.diid.stayflow.booking.application.result.BookingOperationException
import com.diid.stayflow.booking.application.result.BookingOperationFailureKind
import com.diid.stayflow.guest.application.command.EnsureGuestProfileCommand
import com.diid.stayflow.guest.application.port.inbound.EnsureGuestProfileUseCase
import com.diid.stayflow.guest.application.port.inbound.ReadBookingIdentityNamesUseCase
import com.diid.stayflow.guest.application.port.inbound.ReadGuestSummariesUseCase
import com.diid.stayflow.guest.application.port.inbound.SearchGuestIdsUseCase

/** Guest owns encrypted contact storage; booking reads the contact needed for reception comparison. */
class GuestBookingAdapter(
    private val validate: com.diid.stayflow.guest.application.port.inbound.ValidateGuestProfileUseCase,
    private val ensure: EnsureGuestProfileUseCase,
    private val summaries: ReadGuestSummariesUseCase,
    private val searchIds: SearchGuestIdsUseCase,
    private val identityNames: ReadBookingIdentityNamesUseCase,
    private val history: com.diid.stayflow.guest.application.port.inbound.ReadGuestBookingIdsUseCase,
) : BookingGuests {
    override fun validateContact(
        accommodationId: String,
        fullName: String,
        phone: String?,
        email: String?,
        source: String,
    ): String? =
        try {
            bookingContext {
                validate
                    .validate(
                        EnsureGuestProfileCommand(accommodationId, fullName, phone, email, source = source, sameNameOnPhone = true),
                    )?.guestId
            }
        } catch (failure: BookingOperationException) {
            val field = failure.params["field"] as? String ?: throw failure
            throw BookingOperationException(
                failure.code,
                failure.kind,
                failure.message ?: failure.code,
                failure.params + ("field" to "booker.$field"),
            )
        }

    override fun bookingIds(
        accommodationId: String,
        guestId: String,
    ) = bookingContext { history.bookingIds(accommodationId, guestId) }

    /**
     * Guest's field errors name the request field, e.g. `booker.phone`. A typed booker never silently becomes the
     * profile of another person who holds the phone: that is `GUEST_PROFILE_PHONE_TAKEN` for the desk to resolve.
     */
    override fun ensure(
        accommodationId: String,
        fullName: String,
        phone: String?,
        email: String?,
        source: String,
    ): String =
        try {
            bookingContext {
                ensure
                    .execute(
                        EnsureGuestProfileCommand(accommodationId, fullName, phone, email, source = source, sameNameOnPhone = true),
                    ).guestId
            }
        } catch (failure: BookingOperationException) {
            val field = failure.params["field"] as? String ?: throw failure
            throw BookingOperationException(
                failure.code,
                failure.kind,
                failure.message ?: failure.code,
                failure.params + ("field" to "booker.$field"),
            )
        }

    override fun names(
        accommodationId: String,
        guestIds: Collection<String>,
    ): List<BookingGuestName> =
        bookingContext {
            summaries.execute(accommodationId, guestIds).map { BookingGuestName(it.id, it.fullName, it.phone, it.erased) }
        }

    override fun debtor(
        accommodationId: String,
        guestId: String,
    ): BookingDebtor? =
        bookingContext {
            summaries
                .execute(accommodationId, listOf(guestId))
                .singleOrNull()
                ?.takeIf { it.fullName.isNotBlank() }
                ?.let { BookingDebtor(it.fullName, it.phone, it.email) }
        }

    /** A display name only: an unavailable key leaves the name out instead of failing the booking read. */
    override fun identityNames(
        accommodationId: String,
        bookingId: String,
    ): Map<String, String> =
        try {
            bookingContext { identityNames.execute(accommodationId, bookingId) }
        } catch (failure: BookingOperationException) {
            if (failure.kind != BookingOperationFailureKind.UNAVAILABLE) throw failure
            emptyMap()
        }

    override fun search(
        accommodationId: String,
        text: String,
        limit: Int,
    ): List<String> = bookingContext { searchIds.execute(accommodationId, text, limit) }
}
