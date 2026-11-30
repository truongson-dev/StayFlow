package com.diid.stayflow.booking.infrastructure.config

import com.diid.stayflow.booking.application.port.inbound.CloseBookingStayUseCase
import com.diid.stayflow.booking.application.port.inbound.ExtendBookingStayUseCase
import com.diid.stayflow.booking.application.port.inbound.HasBookingRoomHoldUseCase
import com.diid.stayflow.booking.application.port.inbound.LockBookingRoomUseCase
import com.diid.stayflow.booking.application.port.inbound.MoveBookingStayUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadBookingInHouseStayUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadBookingOwnedStaysUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadRoomStayWindowsUseCase
import com.diid.stayflow.booking.application.port.inbound.RegisterBookingStayUseCase
import com.diid.stayflow.booking.application.port.inbound.ReverseBookingStayUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingStayWindows
import com.diid.stayflow.booking.application.port.outbound.BookingStays
import com.diid.stayflow.booking.application.port.outbound.ReservationBookings
import com.diid.stayflow.booking.application.service.BookingRoomHoldService
import com.diid.stayflow.booking.application.service.BookingStayWindowsService
import com.diid.stayflow.booking.application.service.BookingStaysService
import com.diid.stayflow.booking.domain.port.outbound.ManagedReservationRepository
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import java.time.Clock

@Configuration(proxyBeanMethods = false)
class BookingStayConfiguration {
    @Bean
    fun bookingStayWindows(
        windows: ReadRoomStayWindowsUseCase,
        managed: ManagedReservationRepository,
        clock: Clock,
    ): BookingStayWindows = BookingStayWindowsService(windows, managed, clock)

    @Bean
    fun bookingStays(
        register: RegisterBookingStayUseCase,
        extend: ExtendBookingStayUseCase,
        close: CloseBookingStayUseCase,
        move: MoveBookingStayUseCase,
        reverse: ReverseBookingStayUseCase,
    ): BookingStays = BookingStaysService(register, extend, close, move, reverse)

    @Bean
    fun reservationBookings(
        lock: LockBookingRoomUseCase,
        holds: HasBookingRoomHoldUseCase,
        owned: ReadBookingOwnedStaysUseCase,
        inHouse: ReadBookingInHouseStayUseCase,
        managed: ManagedReservationRepository,
    ): ReservationBookings = BookingRoomHoldService(lock, holds, owned, inHouse, managed)
}
