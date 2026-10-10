package com.diid.stayflow.booking

import com.diid.stayflow.booking.adapter.outbound.crosscontext.NotificationGuestQrAdapter
import com.diid.stayflow.booking.application.port.outbound.StayCredential
import com.diid.stayflow.booking.application.service.BookingScope
import com.diid.stayflow.booking.application.service.GuestQrHandOver
import com.diid.stayflow.booking.domain.model.BookingAccommodation
import com.diid.stayflow.booking.domain.model.BookingActorRef
import com.diid.stayflow.notification.application.command.EnqueueGuestQrReadyNotificationCommand
import com.diid.stayflow.notification.application.port.inbound.EnqueueGuestQrReadyNotificationUseCase
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import java.time.Duration
import java.time.Instant
import java.time.ZoneId

/** A desk check-in hands the guest QR to the checking-in staff member's own app, and never ships the credential. */
class GuestQrHandOverTest {
    private val now = Instant.parse("2026-10-06T07:00:00Z")
    private val hotel = BookingAccommodation("hotel", ZoneId.of("Asia/Ho_Chi_Minh"), true)
    private val credential =
        StayCredential("guest.jwt.secret", Instant.parse("2026-10-08T05:00:00Z"), "https://guest.test/s?token=guest.jwt.secret", "stay-1")

    private fun scope(actor: BookingActorRef?) = BookingScope(hotel, actor, now)

    private val desk = scope(BookingActorRef("STAFF", "desk-1"))

    @Test fun `only the staff member who checked in is notified, for that stay, until the desk hand-over lapses`() {
        val notice = GuestQrHandOver.notice(desk, "booking-1", credential, "101", "  An  ")!!
        assertEquals("hotel", notice.accommodationId)
        assertEquals("desk-1", notice.staffId)
        assertEquals("guest-qr:stay-1:${now.toEpochMilli()}", notice.eventId)
        assertEquals("stay-1", notice.reservationId)
        assertEquals("booking-1", notice.bookingId)
        assertEquals("101", notice.roomCode)
        assertEquals("An", notice.guestName)
        assertEquals(now.plus(Duration.ofHours(12)), notice.expiresAt)
        // A stay ending sooner than the hand-over window ends the hand-over with it.
        val short = StayCredential("t", now.plus(Duration.ofHours(3)), "u", "stay-2")
        assertEquals(now.plus(Duration.ofHours(3)), GuestQrHandOver.notice(desk, "b", short, "102", null)?.expiresAt)
        assertNull(GuestQrHandOver.notice(desk, "b", credential, "101", " ")?.guestName)
    }

    @Test fun `an owner or a system check-in hands nothing over`() {
        assertNull(GuestQrHandOver.notice(scope(BookingActorRef("OWNER", "owner-1")), "booking-1", credential, "101", "An"))
        assertNull(GuestQrHandOver.notice(scope(null), "booking-1", credential, "101", "An"))
    }

    @Test fun `the notification reaches one staff inbox and carries ids and display text, never the guest token or URL`() {
        val commands = mutableListOf<EnqueueGuestQrReadyNotificationCommand>()
        val adapter = NotificationGuestQrAdapter(EnqueueGuestQrReadyNotificationUseCase { commands += it })
        adapter.notify(GuestQrHandOver.notice(desk, "booking-1", credential, "101", "An")!!)
        val command = commands.single()
        assertEquals("desk-1", command.staffId)
        assertEquals("guest-qr:stay-1:${now.toEpochMilli()}", command.eventId)
        assertEquals(
            mapOf("reservationId" to "stay-1", "bookingId" to "booking-1", "roomCode" to "101", "guestName" to "An"),
            command.params,
        )
        val shipped = listOf(command.title, command.body) + command.params.values.map(Any::toString)
        shipped.forEach {
            assertFalse(credential.accessToken in it)
            assertFalse("token" in it.lowercase())
            assertFalse("https://" in it)
        }
        assertEquals("Phòng 101 · mở ứng dụng để đưa mã QR cho khách", command.body)
        // Without a name the params simply omit it.
        adapter.notify(GuestQrHandOver.notice(desk, "booking-1", credential, "101", null)!!)
        assertEquals(setOf("reservationId", "bookingId", "roomCode"), commands.last().params.keys)
    }
}
