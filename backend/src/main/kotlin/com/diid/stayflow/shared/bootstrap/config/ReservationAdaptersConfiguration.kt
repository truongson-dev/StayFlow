package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.booking.adapter.outbound.crosscontext.AuthenticationIdentityAdapter
import com.diid.stayflow.booking.adapter.outbound.crosscontext.AuthorizationCapabilityAdapter
import com.diid.stayflow.booking.adapter.outbound.crosscontext.PropertyContextAdapter
import com.diid.stayflow.booking.adapter.outbound.crosscontext.PropertyRoomCheckoutAdapter
import com.diid.stayflow.booking.adapter.outbound.crosscontext.PropertyRoomOccupancyAdapter
import com.diid.stayflow.booking.adapter.outbound.crosscontext.PropertyRoomReleaseAdapter
import com.diid.stayflow.booking.adapter.outbound.crosscontext.StaffActivityAdapter
import com.diid.stayflow.booking.adapter.outbound.crosscontext.TaskCheckoutAdapter
import com.diid.stayflow.booking.adapter.outbound.crosscontext.TaskStayAdapter
import com.diid.stayflow.booking.application.port.inbound.HasBookingRoomHoldUseCase
import com.diid.stayflow.booking.application.port.inbound.LockBookingRoomUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadBookingOwnedStaysUseCase
import com.diid.stayflow.booking.application.port.outbound.ReservationAuthorization
import com.diid.stayflow.booking.application.port.outbound.ReservationBookings
import com.diid.stayflow.booking.application.port.outbound.ReservationCheckoutTasks
import com.diid.stayflow.booking.application.port.outbound.ReservationIdentity
import com.diid.stayflow.booking.application.port.outbound.ReservationProperty
import com.diid.stayflow.booking.application.port.outbound.ReservationRoomCheckout
import com.diid.stayflow.booking.application.port.outbound.ReservationRoomOccupancy
import com.diid.stayflow.booking.application.port.outbound.ReservationRoomRelease
import com.diid.stayflow.booking.application.port.outbound.ReservationStaffActivity
import com.diid.stayflow.booking.application.port.outbound.ReservationStayTasks
import com.diid.stayflow.booking.application.service.BookingRoomHoldService
import com.diid.stayflow.property.application.port.inbound.EnsureRoomOccupiedUseCase
import com.diid.stayflow.property.application.port.inbound.MarkRoomDirtyUseCase
import com.diid.stayflow.property.application.port.inbound.MarkRoomVacantUseCase
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.property.application.port.inbound.ReadRoomContextUseCase
import com.diid.stayflow.property.application.port.inbound.ReadScopedRoomContextUseCase
import com.diid.stayflow.staff.application.port.inbound.AppendStaffActivityUseCase
import com.diid.stayflow.task.application.port.inbound.MoveStayTasksUseCase
import com.diid.stayflow.task.application.port.inbound.WithdrawStayTasksUseCase
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class ReservationAdaptersConfiguration {
    @Bean fun reservationRoomCheckout(dirty: MarkRoomDirtyUseCase): ReservationRoomCheckout = PropertyRoomCheckoutAdapter(dirty)

    @Bean fun reservationRoomRelease(vacant: MarkRoomVacantUseCase): ReservationRoomRelease = PropertyRoomReleaseAdapter(vacant)

    @Bean fun reservationCheckoutTasks(
        create: com.diid.stayflow.task.application.port.inbound.CreateCheckoutTaskUseCase,
    ): ReservationCheckoutTasks = TaskCheckoutAdapter(create)

    @Bean fun reservationStayTasks(
        move: MoveStayTasksUseCase,
        withdraw: WithdrawStayTasksUseCase,
    ): ReservationStayTasks = TaskStayAdapter(move, withdraw)

    @Bean fun reservationStaffActivity(
        append: AppendStaffActivityUseCase,
        audit: com.diid.stayflow.booking.application.port.outbound.BookingAudit,
    ): ReservationStaffActivity = StaffActivityAdapter(append, audit)

    @Bean fun reservationIdentity(identities: ReadCurrentIdentityUseCase): ReservationIdentity = AuthenticationIdentityAdapter(identities)

    @Bean fun reservationAuthorization(authorize: AuthorizeActionUseCase): ReservationAuthorization =
        AuthorizationCapabilityAdapter(
            authorize,
        )

    @Bean fun reservationRoomOccupancy(
        rooms: ReadRoomContextUseCase,
        occupy: EnsureRoomOccupiedUseCase,
    ): ReservationRoomOccupancy = PropertyRoomOccupancyAdapter(rooms, occupy)

    @Bean fun reservationProperty(
        accommodations: ReadAccommodationContextUseCase,
        rooms: ReadScopedRoomContextUseCase,
    ): ReservationProperty = PropertyContextAdapter(accommodations, rooms)
}
