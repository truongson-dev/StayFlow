package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.booking.adapter.outbound.crosscontext.CommunicationCheckoutChatAdapter
import com.diid.stayflow.booking.adapter.outbound.crosscontext.StaffCheckoutChatAdapter
import com.diid.stayflow.booking.adapter.outbound.persistence.JdbcCheckoutConversations
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.service.BookingAccess
import com.diid.stayflow.booking.application.service.CheckoutChatService
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import com.diid.stayflow.communication.application.port.inbound.EnsureCheckoutChannelUseCase
import com.diid.stayflow.staff.application.port.inbound.ReadStaffIdentityContextUseCase
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.JdbcTemplate

@Configuration(proxyBeanMethods = false)
class BookingCheckoutChatConfiguration {
    @Bean
    fun checkoutChatService(
        work: BookingUnitOfWork,
        access: BookingAccess,
        bookings: BookingRepository,
        jdbc: JdbcTemplate,
        channels: EnsureCheckoutChannelUseCase,
        staff: ReadStaffIdentityContextUseCase,
        audit: com.diid.stayflow.booking.application.port.outbound.BookingAudit,
        reservations: com.diid.stayflow.booking.domain.port.outbound.ManagedReservationRepository,
        intents: com.diid.stayflow.booking.domain.port.outbound.ReservationCheckoutIntents,
        desk: com.diid.stayflow.booking.application.service.ManagedReservationDesk,
    ): CheckoutChatService =
        CheckoutChatService(
            work,
            access,
            bookings,
            JdbcCheckoutConversations(jdbc),
            CommunicationCheckoutChatAdapter(channels),
            StaffCheckoutChatAdapter(staff),
            audit,
            reservations,
            intents,
            desk,
        )
}
