package com.diid.stayflow.booking.infrastructure.config

import com.diid.stayflow.booking.adapter.outbound.persistence.JdbcBookingFactsReader
import com.diid.stayflow.booking.adapter.outbound.persistence.JdbcReservationReportingReader
import com.diid.stayflow.booking.application.port.inbound.ReadBookingAttentionFactsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadBookingFactsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadBookingRoomNightsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadBusinessDayBookingFactsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadOverdueStayFactsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadReservationRevenueAccountsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadRoomBookingFactsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadRoomTypeAvailabilityFactsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadRoomTypeOccupancyFactsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadStayArrivalFactsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadStayRevenueFactsUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingFactsReader
import com.diid.stayflow.booking.application.port.outbound.BookingPolicies
import com.diid.stayflow.booking.application.port.outbound.BookingRoomCatalog
import com.diid.stayflow.booking.application.port.outbound.BookingStaySchedule
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.port.outbound.ReservationHistoryReader
import com.diid.stayflow.booking.application.port.outbound.ReservationOccupants
import com.diid.stayflow.booking.application.port.outbound.ReservationReportingReader
import com.diid.stayflow.booking.application.service.BookingAccess
import com.diid.stayflow.booking.application.service.ReadBookingAttentionFactsService
import com.diid.stayflow.booking.application.service.ReadBookingFactsService
import com.diid.stayflow.booking.application.service.ReadBookingRoomNightsService
import com.diid.stayflow.booking.application.service.ReadBusinessDayBookingFactsService
import com.diid.stayflow.booking.application.service.ReadOverdueStayFactsService
import com.diid.stayflow.booking.application.service.ReadReservationRevenueAccountsService
import com.diid.stayflow.booking.application.service.ReadRoomBookingFactsService
import com.diid.stayflow.booking.application.service.ReadRoomTypeOccupancyFactsService
import com.diid.stayflow.booking.application.service.ReadStayArrivalFactsService
import com.diid.stayflow.booking.application.service.ReadStayRevenueFactsService
import com.diid.stayflow.booking.application.service.RoomAvailabilityChecker
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.JdbcTemplate

/** System reads for reporting and e-invoices; no actor, each joins the caller's transaction. */
@Configuration(proxyBeanMethods = false)
class BookingFactsBeans {
    @Bean fun reservationReportingReader(jdbc: org.springframework.jdbc.core.JdbcTemplate): ReservationReportingReader =
        JdbcReservationReportingReader(jdbc)

    @Bean fun readReservationRevenueAccounts(
        work: BookingUnitOfWork,
        access: BookingAccess,
        reservations: ReservationReportingReader,
        people: ReservationOccupants,
    ): ReadReservationRevenueAccountsUseCase = ReadReservationRevenueAccountsService(work, access, reservations, people)

    @Bean fun readRoomTypeAvailabilityFacts(
        work: BookingUnitOfWork,
        access: BookingAccess,
        catalog: BookingRoomCatalog,
        checker: RoomAvailabilityChecker,
        schedule: BookingStaySchedule,
    ): ReadRoomTypeAvailabilityFactsUseCase =
        com.diid.stayflow.booking.application.service
            .ReadRoomTypeAvailabilityFactsService(work, access, catalog, checker, schedule)

    @Bean fun readBusinessDayBookingFacts(
        work: BookingUnitOfWork,
        access: BookingAccess,
        bookings: BookingRepository,
        policies: BookingPolicies,
    ): ReadBusinessDayBookingFactsUseCase = ReadBusinessDayBookingFactsService(work, access, bookings, policies)

    @Bean fun bookingFactsReader(jdbc: JdbcTemplate): BookingFactsReader = JdbcBookingFactsReader(jdbc)

    @Bean fun readBookingFacts(
        work: BookingUnitOfWork,
        access: BookingAccess,
        bookings: BookingFactsReader,
    ): ReadBookingFactsUseCase = ReadBookingFactsService(work, access, bookings)

    @Bean fun readStayArrivalFacts(
        work: BookingUnitOfWork,
        access: BookingAccess,
        bookings: BookingFactsReader,
        reservations: ReservationReportingReader,
    ): ReadStayArrivalFactsUseCase = ReadStayArrivalFactsService(work, access, bookings, reservations)

    @Bean fun readRoomTypeOccupancyFacts(
        work: BookingUnitOfWork,
        access: BookingAccess,
        bookings: BookingRepository,
        reservations: ReservationReportingReader,
    ): ReadRoomTypeOccupancyFactsUseCase = ReadRoomTypeOccupancyFactsService(work, access, bookings, reservations)

    @Bean fun readStayRevenueFacts(
        work: BookingUnitOfWork,
        access: BookingAccess,
        bookings: BookingRepository,
        reservations: ReservationReportingReader,
    ): ReadStayRevenueFactsUseCase = ReadStayRevenueFactsService(work, access, bookings, reservations)

    @Bean fun readRoomBookingFacts(
        work: BookingUnitOfWork,
        access: BookingAccess,
        bookings: BookingRepository,
        facts: BookingFactsReader,
        reservations: ReservationReportingReader,
    ): ReadRoomBookingFactsUseCase = ReadRoomBookingFactsService(work, access, bookings, facts, reservations)

    @Bean fun readBookingAttentionFacts(
        work: BookingUnitOfWork,
        access: BookingAccess,
        bookings: BookingRepository,
        reservations: ReservationReportingReader,
    ): ReadBookingAttentionFactsUseCase = ReadBookingAttentionFactsService(work, access, bookings, reservations)

    @Bean fun readOverdueStayFacts(
        work: BookingUnitOfWork,
        access: BookingAccess,
        facts: BookingFactsReader,
        history: ReservationHistoryReader,
    ): ReadOverdueStayFactsUseCase = ReadOverdueStayFactsService(work, access, facts, history)

    @Bean fun readBookingRoomNights(
        work: BookingUnitOfWork,
        access: BookingAccess,
        bookings: BookingRepository,
        catalog: BookingRoomCatalog,
    ): ReadBookingRoomNightsUseCase = ReadBookingRoomNightsService(work, access, bookings, catalog)
}
