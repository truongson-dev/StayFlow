package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.analytic.application.port.inbound.RecordCheckoutInspectionProgressUseCase
import com.diid.stayflow.analytic.application.port.inbound.RecordGuestServiceRequestProgressUseCase
import com.diid.stayflow.analytic.application.port.inbound.RecordStaffTaskProgressUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.authorization.application.port.inbound.ReadStaffAccessBatchUseCase
import com.diid.stayflow.booking.application.port.inbound.LockStayHousekeepingUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadReservationAccessUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadReservationBookingUseCase
import com.diid.stayflow.communication.application.port.inbound.ArchiveTaskChannelUseCase
import com.diid.stayflow.communication.application.port.inbound.EnsureTaskChannelUseCase
import com.diid.stayflow.configuration.application.port.inbound.ReadHousekeepingConfigurationUseCase
import com.diid.stayflow.configuration.application.port.inbound.ReadTaskSlaConfigurationUseCase
import com.diid.stayflow.guest.application.port.inbound.ReadGuestSummariesUseCase
import com.diid.stayflow.inventory.application.port.inbound.CancelGuestOrderUseCase
import com.diid.stayflow.inventory.application.port.inbound.DeliverGuestOrderUseCase
import com.diid.stayflow.notification.application.port.inbound.CancelTaskNotificationsUseCase
import com.diid.stayflow.notification.application.port.inbound.DeleteTaskNotificationsUseCase
import com.diid.stayflow.notification.application.port.inbound.EnqueueStaffNotificationUseCase
import com.diid.stayflow.notification.application.port.inbound.EnqueueWorkShiftEndingNotificationUseCase
import com.diid.stayflow.notification.application.port.inbound.RelocateTaskNotificationsUseCase
import com.diid.stayflow.property.application.port.inbound.MarkRoomReadyUseCase
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.property.application.port.inbound.ReadScopedRoomContextUseCase
import com.diid.stayflow.staff.application.port.inbound.ReadActiveStaffContextUseCase
import com.diid.stayflow.staff.application.port.inbound.ReadOnDutyStaffContextUseCase
import com.diid.stayflow.staff.application.port.inbound.ReadStaffIdentityContextUseCase
import com.diid.stayflow.task.adapter.outbound.crosscontext.AnalyticTaskProcessAdapter
import com.diid.stayflow.task.adapter.outbound.crosscontext.AuthenticationTaskIdentityAdapter
import com.diid.stayflow.task.adapter.outbound.crosscontext.AuthorizationTaskAdapter
import com.diid.stayflow.task.adapter.outbound.crosscontext.BookingGuestTaskNamesAdapter
import com.diid.stayflow.task.adapter.outbound.crosscontext.BookingTaskStayHousekeepingAdapter
import com.diid.stayflow.task.adapter.outbound.crosscontext.CommunicationTaskChannelsAdapter
import com.diid.stayflow.task.adapter.outbound.crosscontext.ConfigurationTaskHousekeepingAdapter
import com.diid.stayflow.task.adapter.outbound.crosscontext.ConfigurationTaskSlaAdapter
import com.diid.stayflow.task.adapter.outbound.crosscontext.InventoryTaskOrdersAdapter
import com.diid.stayflow.task.adapter.outbound.crosscontext.NotificationTaskNotificationsAdapter
import com.diid.stayflow.task.adapter.outbound.crosscontext.NotificationTaskRemovalAdapter
import com.diid.stayflow.task.adapter.outbound.crosscontext.PropertyTaskAdapter
import com.diid.stayflow.task.adapter.outbound.crosscontext.PropertyTaskRoomsAdapter
import com.diid.stayflow.task.adapter.outbound.crosscontext.ReservationTaskAdapter
import com.diid.stayflow.task.adapter.outbound.crosscontext.StaffTaskDirectoryAdapter
import com.diid.stayflow.task.application.port.outbound.TaskAuthorization
import com.diid.stayflow.task.application.port.outbound.TaskChannels
import com.diid.stayflow.task.application.port.outbound.TaskGuestNames
import com.diid.stayflow.task.application.port.outbound.TaskHousekeepingConfiguration
import com.diid.stayflow.task.application.port.outbound.TaskIdentity
import com.diid.stayflow.task.application.port.outbound.TaskNotificationRemoval
import com.diid.stayflow.task.application.port.outbound.TaskNotifications
import com.diid.stayflow.task.application.port.outbound.TaskOrders
import com.diid.stayflow.task.application.port.outbound.TaskProcessCapture
import com.diid.stayflow.task.application.port.outbound.TaskProperty
import com.diid.stayflow.task.application.port.outbound.TaskReservationAccess
import com.diid.stayflow.task.application.port.outbound.TaskRooms
import com.diid.stayflow.task.application.port.outbound.TaskSlaConfiguration
import com.diid.stayflow.task.application.port.outbound.TaskStaffDirectory
import com.diid.stayflow.task.application.port.outbound.TaskStayHousekeeping
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class TaskAdaptersConfiguration {
    @Bean fun taskAudit(
        audit: com.diid.stayflow.audit.application.port.inbound.RecordAuditEventUseCase,
        bookings: com.diid.stayflow.booking.application.port.inbound.ReadReservationBookingUseCase,
        rooms: ReadScopedRoomContextUseCase,
        staff: ReadStaffIdentityContextUseCase,
    ): com.diid.stayflow.task.application.port.outbound.TaskAudit =
        com.diid.stayflow.task.adapter.outbound.crosscontext
            .HotelTaskAuditAdapter(audit, bookings, rooms, staff)

    @Bean fun taskStayHousekeeping(stays: LockStayHousekeepingUseCase): TaskStayHousekeeping = BookingTaskStayHousekeepingAdapter(stays)

    @Bean fun taskHousekeepingConfiguration(configuration: ReadHousekeepingConfigurationUseCase): TaskHousekeepingConfiguration =
        ConfigurationTaskHousekeepingAdapter(configuration)

    @Bean fun taskSlaConfiguration(configuration: ReadTaskSlaConfigurationUseCase): TaskSlaConfiguration =
        ConfigurationTaskSlaAdapter(configuration)

    @Bean fun taskIdentity(identities: ReadCurrentIdentityUseCase): TaskIdentity = AuthenticationTaskIdentityAdapter(identities)

    @Bean fun taskAuthorization(
        authorize: AuthorizeActionUseCase,
        snapshots: ReadStaffAccessBatchUseCase,
    ): TaskAuthorization = AuthorizationTaskAdapter(authorize, snapshots)

    @Bean fun taskProperty(
        accommodations: ReadAccommodationContextUseCase,
        rooms: ReadScopedRoomContextUseCase,
    ): TaskProperty = PropertyTaskAdapter(accommodations, rooms)

    @Bean fun taskReservationAccess(reservations: ReadReservationAccessUseCase): TaskReservationAccess =
        ReservationTaskAdapter(
            reservations,
        )

    @Bean fun taskGuestNames(
        bookings: ReadReservationBookingUseCase,
        guests: ReadGuestSummariesUseCase,
    ): TaskGuestNames = BookingGuestTaskNamesAdapter(bookings, guests)

    @Bean fun taskStaffDirectory(
        staff: ReadOnDutyStaffContextUseCase,
        identities: ReadStaffIdentityContextUseCase,
        activeStaff: ReadActiveStaffContextUseCase,
    ): TaskStaffDirectory = StaffTaskDirectoryAdapter(staff, identities, activeStaff)

    @Bean fun taskChannels(
        ensure: EnsureTaskChannelUseCase,
        archive: ArchiveTaskChannelUseCase,
    ): TaskChannels = CommunicationTaskChannelsAdapter(ensure, archive)

    @Bean fun taskNotificationRemoval(delete: DeleteTaskNotificationsUseCase): TaskNotificationRemoval =
        NotificationTaskRemovalAdapter(
            delete,
        )

    @Bean fun taskProcessCapture(
        progress: RecordGuestServiceRequestProgressUseCase,
        inspections: RecordCheckoutInspectionProgressUseCase,
        staffTasks: RecordStaffTaskProgressUseCase,
    ): TaskProcessCapture = AnalyticTaskProcessAdapter(progress, inspections, staffTasks)

    @Bean fun taskOrders(
        deliver: DeliverGuestOrderUseCase,
        cancel: CancelGuestOrderUseCase,
    ): TaskOrders = InventoryTaskOrdersAdapter(deliver, cancel)

    @Bean fun taskRooms(
        ready: MarkRoomReadyUseCase,
        rooms: ReadScopedRoomContextUseCase,
    ): TaskRooms = PropertyTaskRoomsAdapter(ready, rooms)

    @Bean fun taskNotifications(
        enqueue: EnqueueStaffNotificationUseCase,
        cancel: CancelTaskNotificationsUseCase,
        shiftEnding: EnqueueWorkShiftEndingNotificationUseCase,
        relocate: RelocateTaskNotificationsUseCase,
    ): TaskNotifications = NotificationTaskNotificationsAdapter(enqueue, cancel, shiftEnding, relocate)
}
