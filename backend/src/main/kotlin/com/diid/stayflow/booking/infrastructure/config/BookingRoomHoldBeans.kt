package com.diid.stayflow.booking.infrastructure.config

import com.diid.stayflow.booking.application.port.inbound.HasBookingRoomHoldUseCase
import com.diid.stayflow.booking.application.port.inbound.LockBookingRoomUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadBookingInHouseStayUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadBookingOwnedStaysUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadPricedStaysUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadRoomWithdrawalUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadStayReferencesUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingRoomCatalog
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.service.BookingAccess
import com.diid.stayflow.booking.application.service.HasBookingRoomHoldService
import com.diid.stayflow.booking.application.service.LockBookingRoomService
import com.diid.stayflow.booking.application.service.ReadBookingInHouseStayService
import com.diid.stayflow.booking.application.service.ReadBookingOwnedStaysService
import com.diid.stayflow.booking.application.service.ReadPricedStaysService
import com.diid.stayflow.booking.application.service.ReadRoomWithdrawalService
import com.diid.stayflow.booking.application.service.ReadStayReferencesService
import com.diid.stayflow.booking.application.service.RoomAvailabilityChecker
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import com.diid.stayflow.booking.domain.port.outbound.ManagedReservationRepository
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

/** System ports reservation calls back (decisions B3, B4); none depends on a reservation write port, so no bean cycle. */
@Configuration(proxyBeanMethods = false)
class BookingRoomHoldBeans {
    @Bean fun lockBookingRoom(
        work: BookingUnitOfWork,
        catalog: BookingRoomCatalog,
        checker: RoomAvailabilityChecker,
    ): LockBookingRoomUseCase = LockBookingRoomService(work, catalog, checker)

    @Bean fun hasBookingRoomHold(
        work: BookingUnitOfWork,
        access: BookingAccess,
        bookings: BookingRepository,
        catalog: BookingRoomCatalog,
        checker: RoomAvailabilityChecker,
    ): HasBookingRoomHoldUseCase = HasBookingRoomHoldService(work, access, bookings, catalog, checker)

    /** Property's room deactivation and type change (B13). */
    @Bean fun readRoomWithdrawal(
        work: BookingUnitOfWork,
        access: BookingAccess,
        bookings: BookingRepository,
        catalog: BookingRoomCatalog,
        checker: RoomAvailabilityChecker,
    ): ReadRoomWithdrawalUseCase = ReadRoomWithdrawalService(work, access, bookings, catalog, checker)

    @Bean fun readBookingOwnedStays(
        work: BookingUnitOfWork,
        bookings: BookingRepository,
    ): ReadBookingOwnedStaysUseCase = ReadBookingOwnedStaysService(work, bookings)

    @Bean fun readBookingInHouseStay(
        work: BookingUnitOfWork,
        bookings: BookingRepository,
    ): ReadBookingInHouseStayUseCase = ReadBookingInHouseStayService(work, bookings)

    /** Property's PMS mode switch (decisions I10, T11b); it depends on no property port, so no bean cycle. */
    @Bean fun readPricedStays(
        work: BookingUnitOfWork,
        bookings: BookingRepository,
        reservations: ManagedReservationRepository,
    ): ReadPricedStaysUseCase = ReadPricedStaysService(work, bookings, reservations)

    @Bean fun readStayReferences(
        work: BookingUnitOfWork,
        bookings: BookingRepository,
        reservations: ManagedReservationRepository,
    ): ReadStayReferencesUseCase = ReadStayReferencesService(work, bookings, reservations)
}
