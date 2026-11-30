package com.diid.stayflow.task.infrastructure.config

import com.diid.stayflow.task.adapter.outbound.media.FilesystemTaskMediaStorage
import com.diid.stayflow.task.adapter.outbound.persistence.JpaOpenTaskFactsReader
import com.diid.stayflow.task.adapter.outbound.persistence.JpaTaskActivityRepository
import com.diid.stayflow.task.adapter.outbound.persistence.JpaTaskAttachmentRepository
import com.diid.stayflow.task.adapter.outbound.persistence.JpaTaskRepository
import com.diid.stayflow.task.adapter.outbound.transaction.SpringTaskUnitOfWork
import com.diid.stayflow.task.application.port.inbound.AlertGuestMessageUseCase
import com.diid.stayflow.task.application.port.inbound.AssignTaskUseCase
import com.diid.stayflow.task.application.port.inbound.CancelCheckoutInspectionsUseCase
import com.diid.stayflow.task.application.port.inbound.CancelTaskUseCase
import com.diid.stayflow.task.application.port.inbound.ChangeTaskDeferralUseCase
import com.diid.stayflow.task.application.port.inbound.ClaimTaskUseCase
import com.diid.stayflow.task.application.port.inbound.CloseGuestRequestUseCase
import com.diid.stayflow.task.application.port.inbound.CompleteTaskUseCase
import com.diid.stayflow.task.application.port.inbound.CreateCheckoutInspectionTaskUseCase
import com.diid.stayflow.task.application.port.inbound.CreateCheckoutTaskUseCase
import com.diid.stayflow.task.application.port.inbound.CreateScheduledHousekeepingUseCase
import com.diid.stayflow.task.application.port.inbound.CreateTaskUseCase
import com.diid.stayflow.task.application.port.inbound.DeleteInternalTaskUseCase
import com.diid.stayflow.task.application.port.inbound.DownloadTaskAttachmentUseCase
import com.diid.stayflow.task.application.port.inbound.EditInternalTaskUseCase
import com.diid.stayflow.task.application.port.inbound.HasHousekeepingInspectorUseCase
import com.diid.stayflow.task.application.port.inbound.ListEligibleTaskStaffUseCase
import com.diid.stayflow.task.application.port.inbound.ListTaskActivitiesUseCase
import com.diid.stayflow.task.application.port.inbound.ListTaskAttachmentsUseCase
import com.diid.stayflow.task.application.port.inbound.ListTasksUseCase
import com.diid.stayflow.task.application.port.inbound.MoveStayTasksUseCase
import com.diid.stayflow.task.application.port.inbound.ProcessTaskDeadlinesUseCase
import com.diid.stayflow.task.application.port.inbound.ProcessTaskHoldersUseCase
import com.diid.stayflow.task.application.port.inbound.ReadCheckoutInspectionUseCase
import com.diid.stayflow.task.application.port.inbound.ReadCheckoutInspectionsUseCase
import com.diid.stayflow.task.application.port.inbound.ReadOpenTaskFactsUseCase
import com.diid.stayflow.task.application.port.inbound.ReadTaskAttachmentUseCase
import com.diid.stayflow.task.application.port.inbound.ReadTaskCommunicationContextUseCase
import com.diid.stayflow.task.application.port.inbound.ReadTaskNotificationDeliveryPolicyUseCase
import com.diid.stayflow.task.application.port.inbound.ReadTaskNotificationEligibilityUseCase
import com.diid.stayflow.task.application.port.inbound.ReadTaskOfferUseCase
import com.diid.stayflow.task.application.port.inbound.ReadTaskOutcomesUseCase
import com.diid.stayflow.task.application.port.inbound.ReadTaskUseCase
import com.diid.stayflow.task.application.port.inbound.ReassignTaskUseCase
import com.diid.stayflow.task.application.port.inbound.ReconcileRoomCleaningUseCase
import com.diid.stayflow.task.application.port.inbound.ReleaseHeldTasksUseCase
import com.diid.stayflow.task.application.port.inbound.ReleaseTaskUseCase
import com.diid.stayflow.task.application.port.inbound.SeeTaskCompletionUseCase
import com.diid.stayflow.task.application.port.inbound.UploadTaskAttachmentUseCase
import com.diid.stayflow.task.application.port.inbound.WithdrawStayTasksUseCase
import com.diid.stayflow.task.application.port.inbound.WithdrawTaskUseCase
import com.diid.stayflow.task.application.port.outbound.OpenTaskFactsReader
import com.diid.stayflow.task.application.port.outbound.TaskAuthorization
import com.diid.stayflow.task.application.port.outbound.TaskChannels
import com.diid.stayflow.task.application.port.outbound.TaskDeadlineFailures
import com.diid.stayflow.task.application.port.outbound.TaskGuestNames
import com.diid.stayflow.task.application.port.outbound.TaskHolderFailures
import com.diid.stayflow.task.application.port.outbound.TaskHousekeepingConfiguration
import com.diid.stayflow.task.application.port.outbound.TaskIdentity
import com.diid.stayflow.task.application.port.outbound.TaskMediaStorage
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
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.application.service.AlertGuestMessageService
import com.diid.stayflow.task.application.service.AssignTaskService
import com.diid.stayflow.task.application.service.CancelCheckoutInspectionsService
import com.diid.stayflow.task.application.service.CancelTaskService
import com.diid.stayflow.task.application.service.ChangeTaskDeferralService
import com.diid.stayflow.task.application.service.ClaimTaskService
import com.diid.stayflow.task.application.service.CloseGuestRequestService
import com.diid.stayflow.task.application.service.CompleteTaskService
import com.diid.stayflow.task.application.service.CreateCheckoutInspectionTaskService
import com.diid.stayflow.task.application.service.CreateCheckoutTaskService
import com.diid.stayflow.task.application.service.CreateScheduledHousekeepingService
import com.diid.stayflow.task.application.service.CreateTaskService
import com.diid.stayflow.task.application.service.DeleteInternalTaskService
import com.diid.stayflow.task.application.service.DownloadTaskAttachmentService
import com.diid.stayflow.task.application.service.EditInternalTaskService
import com.diid.stayflow.task.application.service.HasHousekeepingInspectorService
import com.diid.stayflow.task.application.service.ListEligibleTaskStaffService
import com.diid.stayflow.task.application.service.ListTaskActivitiesService
import com.diid.stayflow.task.application.service.ListTaskAttachmentsService
import com.diid.stayflow.task.application.service.ListTasksService
import com.diid.stayflow.task.application.service.MoveStayTasksService
import com.diid.stayflow.task.application.service.ProcessTaskDeadlinesService
import com.diid.stayflow.task.application.service.ProcessTaskHoldersService
import com.diid.stayflow.task.application.service.ReadCheckoutInspectionService
import com.diid.stayflow.task.application.service.ReadCheckoutInspectionsService
import com.diid.stayflow.task.application.service.ReadOpenTaskFactsService
import com.diid.stayflow.task.application.service.ReadTaskAttachmentService
import com.diid.stayflow.task.application.service.ReadTaskCommunicationContextService
import com.diid.stayflow.task.application.service.ReadTaskNotificationDeliveryPolicyService
import com.diid.stayflow.task.application.service.ReadTaskNotificationEligibilityService
import com.diid.stayflow.task.application.service.ReadTaskOfferService
import com.diid.stayflow.task.application.service.ReadTaskOutcomesService
import com.diid.stayflow.task.application.service.ReadTaskService
import com.diid.stayflow.task.application.service.ReassignTaskService
import com.diid.stayflow.task.application.service.ReconcileRoomCleaningService
import com.diid.stayflow.task.application.service.ReleaseHeldTasksService
import com.diid.stayflow.task.application.service.ReleaseTaskService
import com.diid.stayflow.task.application.service.RoomTaskIssuer
import com.diid.stayflow.task.application.service.SeeTaskCompletionService
import com.diid.stayflow.task.application.service.TaskAccess
import com.diid.stayflow.task.application.service.TaskBroadcast
import com.diid.stayflow.task.application.service.TaskDeferrals
import com.diid.stayflow.task.application.service.TaskEscalation
import com.diid.stayflow.task.application.service.TaskHistory
import com.diid.stayflow.task.application.service.TaskProcessProgress
import com.diid.stayflow.task.application.service.TaskRelease
import com.diid.stayflow.task.application.service.UploadTaskAttachmentService
import com.diid.stayflow.task.application.service.WithdrawStayTasksService
import com.diid.stayflow.task.application.service.WithdrawTaskService
import com.diid.stayflow.task.domain.port.outbound.TaskActivityRepository
import com.diid.stayflow.task.domain.port.outbound.TaskAttachmentRepository
import com.diid.stayflow.task.domain.port.outbound.TaskRepository
import jakarta.persistence.EntityManager
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.transaction.PlatformTransactionManager
import java.nio.file.Path
import java.time.Clock

@Configuration(proxyBeanMethods = false)
class TaskApplicationConfiguration {
    @Bean fun hasHousekeepingInspector(
        work: TaskUnitOfWork,
        directory: TaskStaffDirectory,
        authorization: TaskAuthorization,
    ): HasHousekeepingInspectorUseCase =
        HasHousekeepingInspectorService(
            work,
            directory,
            authorization,
            com.diid.stayflow.task.domain.service
                .TaskAccessPolicy(),
        )

    @Bean fun reconcileRoomCleaning(
        work: TaskUnitOfWork,
        tasks: TaskRepository,
        issuer: RoomTaskIssuer,
        history: TaskHistory,
        broadcast: TaskBroadcast,
        process: TaskProcessProgress,
        clock: Clock,
    ): ReconcileRoomCleaningUseCase = ReconcileRoomCleaningService(work, tasks, issuer, history, broadcast, process, clock)

    @Bean fun taskUnitOfWork(manager: PlatformTransactionManager): TaskUnitOfWork = SpringTaskUnitOfWork(manager)

    @Bean fun taskRepository(em: EntityManager): TaskRepository = JpaTaskRepository(em)

    @Bean fun taskAttachmentRepository(em: EntityManager): TaskAttachmentRepository = JpaTaskAttachmentRepository(em)

    @Bean fun taskActivityRepository(em: EntityManager): TaskActivityRepository = JpaTaskActivityRepository(em)

    @Bean fun taskMediaStorage(
        @Value("\${task.media.root:data/task-media}") root: String,
        @Value("\${task.media.max-image-bytes:10485760}") imageLimit: Long,
        @Value("\${task.media.max-video-bytes:52428800}") videoLimit: Long,
    ): TaskMediaStorage = FilesystemTaskMediaStorage(Path.of(root), imageLimit, videoLimit)

    @Bean fun taskAccess(
        identity: TaskIdentity,
        authorization: TaskAuthorization,
        property: TaskProperty,
        reservations: TaskReservationAccess,
        directory: TaskStaffDirectory,
        clock: Clock,
        configuration: TaskSlaConfiguration,
        subscription: com.diid.stayflow.task.application.port.outbound.TaskSubscription,
    ) = TaskAccess(identity, authorization, property, reservations, directory, clock, configuration, subscription)

    @Bean fun taskHistory(
        activities: TaskActivityRepository,
        audit: com.diid.stayflow.task.application.port.outbound.TaskAudit,
    ) = TaskHistory(activities, audit)

    @Bean fun taskProcessProgress(capture: TaskProcessCapture) = TaskProcessProgress(capture)

    @Bean fun taskBroadcast(
        access: TaskAccess,
        notifications: TaskNotifications,
    ) = TaskBroadcast(access, notifications)

    @Bean fun createTask(
        work: TaskUnitOfWork,
        access: TaskAccess,
        tasks: TaskRepository,
        channels: TaskChannels,
        history: TaskHistory,
        broadcast: TaskBroadcast,
        clock: Clock,
        configuration: TaskSlaConfiguration,
        process: TaskProcessProgress,
    ): CreateTaskUseCase = CreateTaskService(work, access, tasks, channels, history, broadcast, clock, configuration, process)

    @Bean fun checkoutTaskIssuer(
        access: TaskAccess,
        tasks: TaskRepository,
        history: TaskHistory,
        broadcast: TaskBroadcast,
        clock: Clock,
        configuration: TaskSlaConfiguration,
        process: TaskProcessProgress,
        escalation: TaskEscalation,
    ) = RoomTaskIssuer(access, tasks, history, broadcast, clock, configuration, process, escalation)

    @Bean fun createCheckoutTask(
        work: TaskUnitOfWork,
        issuer: RoomTaskIssuer,
    ): CreateCheckoutTaskUseCase = CreateCheckoutTaskService(work, issuer)

    @Bean fun createCheckoutInspectionTask(
        work: TaskUnitOfWork,
        tasks: TaskRepository,
        reservations: TaskReservationAccess,
        issuer: RoomTaskIssuer,
    ): CreateCheckoutInspectionTaskUseCase = CreateCheckoutInspectionTaskService(work, tasks, reservations, issuer)

    @Bean fun readCheckoutInspections(
        work: TaskUnitOfWork,
        tasks: TaskRepository,
    ): ReadCheckoutInspectionsUseCase = ReadCheckoutInspectionsService(work, tasks)

    @Bean fun readCheckoutInspection(
        work: TaskUnitOfWork,
        tasks: TaskRepository,
    ): ReadCheckoutInspectionUseCase = ReadCheckoutInspectionService(work, tasks)

    @Bean fun readTaskOutcomes(
        work: TaskUnitOfWork,
        tasks: TaskRepository,
    ): ReadTaskOutcomesUseCase = ReadTaskOutcomesService(work, tasks)

    @Bean fun openTaskFactsReader(em: EntityManager): OpenTaskFactsReader = JpaOpenTaskFactsReader(em)

    @Bean fun readOpenTaskFacts(
        work: TaskUnitOfWork,
        tasks: OpenTaskFactsReader,
    ): ReadOpenTaskFactsUseCase = ReadOpenTaskFactsService(work, tasks)

    @Bean fun claimTask(
        work: TaskUnitOfWork,
        access: TaskAccess,
        tasks: TaskRepository,
        history: TaskHistory,
        broadcast: TaskBroadcast,
        clock: Clock,
        configuration: TaskSlaConfiguration,
        process: TaskProcessProgress,
    ): ClaimTaskUseCase = ClaimTaskService(work, access, tasks, history, broadcast, clock, configuration, process)

    @Bean fun assignTask(
        work: TaskUnitOfWork,
        access: TaskAccess,
        tasks: TaskRepository,
        history: TaskHistory,
        broadcast: TaskBroadcast,
        clock: Clock,
        configuration: TaskSlaConfiguration,
        process: TaskProcessProgress,
    ): AssignTaskUseCase = AssignTaskService(work, access, tasks, history, broadcast, clock, configuration, process)

    @Bean fun taskEscalation(
        tasks: TaskRepository,
        history: TaskHistory,
        broadcast: TaskBroadcast,
        process: TaskProcessProgress,
    ) = TaskEscalation(tasks, history, broadcast, process)

    @Bean fun taskRelease(
        tasks: TaskRepository,
        history: TaskHistory,
        broadcast: TaskBroadcast,
        configuration: TaskSlaConfiguration,
        process: TaskProcessProgress,
        clock: Clock,
    ) = TaskRelease(tasks, history, broadcast, configuration, process, clock)

    @Bean fun releaseTask(
        work: TaskUnitOfWork,
        access: TaskAccess,
        tasks: TaskRepository,
        release: TaskRelease,
    ): ReleaseTaskUseCase = ReleaseTaskService(work, access, tasks, release)

    @Bean fun reassignTask(
        work: TaskUnitOfWork,
        access: TaskAccess,
        tasks: TaskRepository,
        history: TaskHistory,
        broadcast: TaskBroadcast,
        process: TaskProcessProgress,
        clock: Clock,
    ): ReassignTaskUseCase = ReassignTaskService(work, access, tasks, history, broadcast, process, clock)

    @Bean fun releaseHeldTasks(
        work: TaskUnitOfWork,
        access: TaskAccess,
        tasks: TaskRepository,
        release: TaskRelease,
    ): ReleaseHeldTasksUseCase = ReleaseHeldTasksService(work, access, tasks, release)

    @Bean fun cancelTask(
        work: TaskUnitOfWork,
        access: TaskAccess,
        tasks: TaskRepository,
        history: TaskHistory,
        broadcast: TaskBroadcast,
        clock: Clock,
        channels: TaskChannels,
        process: TaskProcessProgress,
        orders: TaskOrders,
    ): CancelTaskUseCase = CancelTaskService(work, access, tasks, history, broadcast, clock, channels, process, orders)

    @Bean fun seeTaskCompletion(
        work: TaskUnitOfWork,
        access: TaskAccess,
        tasks: TaskRepository,
        clock: Clock,
        process: TaskProcessProgress,
    ): SeeTaskCompletionUseCase = SeeTaskCompletionService(work, access, tasks, clock, process)

    @Bean fun closeGuestRequest(
        work: TaskUnitOfWork,
        access: TaskAccess,
        tasks: TaskRepository,
        history: TaskHistory,
        broadcast: TaskBroadcast,
        clock: Clock,
        channels: TaskChannels,
        process: TaskProcessProgress,
        orders: TaskOrders,
    ): CloseGuestRequestUseCase = CloseGuestRequestService(work, access, tasks, history, broadcast, clock, channels, process, orders)

    @Bean fun withdrawTask(
        work: TaskUnitOfWork,
        tasks: TaskRepository,
        history: TaskHistory,
        broadcast: TaskBroadcast,
        clock: Clock,
        channels: TaskChannels,
        process: TaskProcessProgress,
    ): WithdrawTaskUseCase = WithdrawTaskService(work, tasks, history, broadcast, clock, channels, process)

    @Bean fun cancelCheckoutInspections(
        work: TaskUnitOfWork,
        tasks: TaskRepository,
        history: TaskHistory,
        broadcast: TaskBroadcast,
        clock: Clock,
        channels: TaskChannels,
        process: TaskProcessProgress,
    ): CancelCheckoutInspectionsUseCase = CancelCheckoutInspectionsService(work, tasks, history, broadcast, clock, channels, process)

    @Bean fun createScheduledHousekeeping(
        work: TaskUnitOfWork,
        tasks: TaskRepository,
        configuration: TaskHousekeepingConfiguration,
        access: TaskAccess,
        issuer: RoomTaskIssuer,
        clock: Clock,
    ): CreateScheduledHousekeepingUseCase = CreateScheduledHousekeepingService(work, tasks, configuration, access, issuer, clock)

    @Bean fun moveStayTasks(
        work: TaskUnitOfWork,
        tasks: TaskRepository,
        history: TaskHistory,
        broadcast: TaskBroadcast,
        clock: Clock,
        channels: TaskChannels,
        process: TaskProcessProgress,
    ): MoveStayTasksUseCase = MoveStayTasksService(work, tasks, history, broadcast, clock, channels, process)

    @Bean fun withdrawStayTasks(
        work: TaskUnitOfWork,
        tasks: TaskRepository,
        history: TaskHistory,
        broadcast: TaskBroadcast,
        clock: Clock,
        channels: TaskChannels,
        process: TaskProcessProgress,
        orders: TaskOrders,
    ): WithdrawStayTasksUseCase = WithdrawStayTasksService(work, tasks, history, broadcast, clock, channels, process, orders)

    @Bean fun completeTask(
        work: TaskUnitOfWork,
        access: TaskAccess,
        tasks: TaskRepository,
        history: TaskHistory,
        broadcast: TaskBroadcast,
        clock: Clock,
        channels: TaskChannels,
        process: TaskProcessProgress,
        orders: TaskOrders,
        rooms: TaskRooms,
        housekeeping: TaskHousekeepingConfiguration,
        issuer: RoomTaskIssuer,
        stays: TaskStayHousekeeping,
    ): CompleteTaskUseCase =
        CompleteTaskService(
            work,
            access,
            tasks,
            history,
            broadcast,
            clock,
            channels,
            process,
            orders,
            rooms,
            housekeeping,
            issuer,
            stays,
        )

    @Bean fun editInternalTask(
        work: TaskUnitOfWork,
        access: TaskAccess,
        tasks: TaskRepository,
        attachments: TaskAttachmentRepository,
        activities: TaskActivityRepository,
        media: TaskMediaStorage,
        history: TaskHistory,
        clock: Clock,
    ): EditInternalTaskUseCase = EditInternalTaskService(work, access, tasks, attachments, activities, media, history, clock)

    @Bean fun deleteInternalTask(
        work: TaskUnitOfWork,
        access: TaskAccess,
        tasks: TaskRepository,
        attachments: TaskAttachmentRepository,
        media: TaskMediaStorage,
        notifications: TaskNotificationRemoval,
        process: TaskProcessProgress,
        clock: Clock,
        audit: com.diid.stayflow.task.application.port.outbound.TaskAudit,
    ): DeleteInternalTaskUseCase = DeleteInternalTaskService(work, access, tasks, attachments, media, notifications, process, clock, audit)

    @Bean fun readTaskAttachment(
        work: TaskUnitOfWork,
        access: TaskAccess,
        tasks: TaskRepository,
        attachments: TaskAttachmentRepository,
    ): ReadTaskAttachmentUseCase = ReadTaskAttachmentService(work, access, tasks, attachments)

    @Bean fun readTask(
        work: TaskUnitOfWork,
        access: TaskAccess,
        tasks: TaskRepository,
        activities: TaskActivityRepository,
        guestNames: TaskGuestNames,
    ): ReadTaskUseCase = ReadTaskService(work, access, tasks, activities, guestNames)

    @Bean fun readTaskOffer(
        work: TaskUnitOfWork,
        access: TaskAccess,
        tasks: TaskRepository,
    ): ReadTaskOfferUseCase = ReadTaskOfferService(work, access, tasks)

    @Bean fun listTasks(
        work: TaskUnitOfWork,
        access: TaskAccess,
        authorization: TaskAuthorization,
        tasks: TaskRepository,
        activities: TaskActivityRepository,
        guestNames: TaskGuestNames,
        clock: Clock,
    ): ListTasksUseCase = ListTasksService(work, access, authorization, tasks, activities, guestNames, clock)

    @Bean fun listEligibleTaskStaff(
        work: TaskUnitOfWork,
        access: TaskAccess,
        tasks: TaskRepository,
    ): ListEligibleTaskStaffUseCase = ListEligibleTaskStaffService(work, access, tasks)

    @Bean fun listTaskActivities(
        work: TaskUnitOfWork,
        access: TaskAccess,
        tasks: TaskRepository,
        activities: TaskActivityRepository,
    ): ListTaskActivitiesUseCase = ListTaskActivitiesService(work, access, tasks, activities)

    @Bean fun readTaskCommunicationContext(
        work: TaskUnitOfWork,
        tasks: TaskRepository,
    ): ReadTaskCommunicationContextUseCase = ReadTaskCommunicationContextService(work, tasks)

    @Bean fun alertGuestMessage(
        work: TaskUnitOfWork,
        tasks: TaskRepository,
        broadcast: TaskBroadcast,
        clock: Clock,
    ): AlertGuestMessageUseCase = AlertGuestMessageService(work, tasks, broadcast, clock)

    @Bean fun readTaskNotificationDeliveryPolicy(
        work: TaskUnitOfWork,
        tasks: TaskRepository,
        access: TaskAccess,
        clock: Clock,
        configuration: TaskSlaConfiguration,
    ): ReadTaskNotificationDeliveryPolicyUseCase = ReadTaskNotificationDeliveryPolicyService(work, tasks, access, clock, configuration)

    @Bean fun readTaskNotificationEligibility(policy: ReadTaskNotificationDeliveryPolicyUseCase): ReadTaskNotificationEligibilityUseCase =
        ReadTaskNotificationEligibilityService(policy)

    @Bean fun taskDeadlineFailures(): TaskDeadlineFailures =
        TaskDeadlineFailures { id, failure ->
            LoggerFactory
                .getLogger(
                    "TaskDeadlines",
                ).error("Task deadline processing failed for {} ({})", id, failure.javaClass.simpleName)
        }

    @Bean fun changeTaskDeferral(
        work: TaskUnitOfWork,
        access: TaskAccess,
        tasks: TaskRepository,
        deferrals: TaskDeferrals,
        clock: Clock,
    ): ChangeTaskDeferralUseCase = ChangeTaskDeferralService(work, access, tasks, deferrals, clock)

    @Bean fun taskDeferrals(
        tasks: TaskRepository,
        history: TaskHistory,
        broadcast: TaskBroadcast,
        configuration: TaskSlaConfiguration,
        process: TaskProcessProgress,
    ) = TaskDeferrals(tasks, history, broadcast, configuration, process)

    @Bean fun processTaskDeadlines(
        work: TaskUnitOfWork,
        tasks: TaskRepository,
        history: TaskHistory,
        broadcast: TaskBroadcast,
        clock: Clock,
        failures: TaskDeadlineFailures,
        configuration: TaskSlaConfiguration,
        process: TaskProcessProgress,
        deferrals: TaskDeferrals,
        escalation: TaskEscalation,
    ): ProcessTaskDeadlinesUseCase =
        ProcessTaskDeadlinesService(work, tasks, history, broadcast, clock, failures, configuration, process, deferrals, escalation)

    @Bean fun taskHolderFailures(): TaskHolderFailures =
        TaskHolderFailures { id, failure ->
            LoggerFactory
                .getLogger(
                    "TaskHolders",
                ).error("Task holder shift processing failed for {} ({})", id, failure.javaClass.simpleName)
        }

    @Bean fun processTaskHolders(
        work: TaskUnitOfWork,
        tasks: TaskRepository,
        directory: TaskStaffDirectory,
        authorization: TaskAuthorization,
        notifications: TaskNotifications,
        release: TaskRelease,
        failures: TaskHolderFailures,
        clock: Clock,
    ): ProcessTaskHoldersUseCase = ProcessTaskHoldersService(work, tasks, directory, authorization, notifications, release, failures, clock)

    @Bean fun uploadTaskAttachment(
        work: TaskUnitOfWork,
        access: TaskAccess,
        tasks: TaskRepository,
        attachments: TaskAttachmentRepository,
        media: TaskMediaStorage,
        clock: Clock,
        audit: com.diid.stayflow.task.application.port.outbound.TaskAudit,
    ): UploadTaskAttachmentUseCase = UploadTaskAttachmentService(work, access, tasks, attachments, media, clock, audit)

    @Bean fun listTaskAttachments(
        work: TaskUnitOfWork,
        access: TaskAccess,
        tasks: TaskRepository,
        attachments: TaskAttachmentRepository,
        activities: TaskActivityRepository,
    ): ListTaskAttachmentsUseCase = ListTaskAttachmentsService(work, access, tasks, attachments, activities)

    @Bean fun downloadTaskAttachment(
        work: TaskUnitOfWork,
        access: TaskAccess,
        tasks: TaskRepository,
        attachments: TaskAttachmentRepository,
        media: TaskMediaStorage,
    ): DownloadTaskAttachmentUseCase = DownloadTaskAttachmentService(work, access, tasks, attachments, media)
}
