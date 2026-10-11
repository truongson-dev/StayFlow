package com.diid.stayflow.staff.infrastructure.config

import com.diid.stayflow.shared.infrastructure.mail.AfterCommitMailer
import com.diid.stayflow.shared.infrastructure.mail.MailNotices
import com.diid.stayflow.staff.adapter.outbound.email.EmailStaffMail
import com.diid.stayflow.staff.adapter.outbound.transaction.SpringStaffUnitOfWork
import com.diid.stayflow.staff.application.port.inbound.AppendStaffActivityUseCase
import com.diid.stayflow.staff.application.port.inbound.ChangeStaffStatusUseCase
import com.diid.stayflow.staff.application.port.inbound.CloseWorkShiftUseCase
import com.diid.stayflow.staff.application.port.inbound.CreateStaffUseCase
import com.diid.stayflow.staff.application.port.inbound.ExpireDueWorkShiftsUseCase
import com.diid.stayflow.staff.application.port.inbound.ExtendCurrentWorkShiftUseCase
import com.diid.stayflow.staff.application.port.inbound.ListOnDutyStaffUseCase
import com.diid.stayflow.staff.application.port.inbound.ListStaffActivitiesUseCase
import com.diid.stayflow.staff.application.port.inbound.ListStaffRosterUseCase
import com.diid.stayflow.staff.application.port.inbound.ListStaffUseCase
import com.diid.stayflow.staff.application.port.inbound.ReadMonitoringStaffUseCase
import com.diid.stayflow.staff.application.port.inbound.ReadStaffIdentityContextUseCase
import com.diid.stayflow.staff.application.port.inbound.ReadStaffShiftSpansUseCase
import com.diid.stayflow.staff.application.port.inbound.ReadWorkShiftContextUseCase
import com.diid.stayflow.staff.application.port.inbound.RequestCreateStaffChallengeUseCase
import com.diid.stayflow.staff.application.port.inbound.StartOrResumeWorkShiftUseCase
import com.diid.stayflow.staff.application.port.inbound.StopCurrentWorkShiftUseCase
import com.diid.stayflow.staff.application.port.inbound.UpdateStaffProfileUseCase
import com.diid.stayflow.staff.application.port.outbound.StaffAccommodation
import com.diid.stayflow.staff.application.port.outbound.StaffActionVerification
import com.diid.stayflow.staff.application.port.outbound.StaffAudit
import com.diid.stayflow.staff.application.port.outbound.StaffAuthorization
import com.diid.stayflow.staff.application.port.outbound.StaffCredentials
import com.diid.stayflow.staff.application.port.outbound.StaffExpiryFailures
import com.diid.stayflow.staff.application.port.outbound.StaffIdentity
import com.diid.stayflow.staff.application.port.outbound.StaffMail
import com.diid.stayflow.staff.application.port.outbound.StaffRoleDirectory
import com.diid.stayflow.staff.application.port.outbound.StaffSessions
import com.diid.stayflow.staff.application.port.outbound.StaffUnitOfWork
import com.diid.stayflow.staff.application.service.AppendStaffActivityService
import com.diid.stayflow.staff.application.service.ChangeStaffStatusService
import com.diid.stayflow.staff.application.service.CloseWorkShiftService
import com.diid.stayflow.staff.application.service.CreateStaffService
import com.diid.stayflow.staff.application.service.ExpireDueWorkShiftsService
import com.diid.stayflow.staff.application.service.ExtendCurrentWorkShiftService
import com.diid.stayflow.staff.application.service.ListOnDutyStaffService
import com.diid.stayflow.staff.application.service.ListStaffActivitiesService
import com.diid.stayflow.staff.application.service.ListStaffRosterService
import com.diid.stayflow.staff.application.service.ListStaffService
import com.diid.stayflow.staff.application.service.MyWorkShiftService
import com.diid.stayflow.staff.application.service.ReadMonitoringStaffService
import com.diid.stayflow.staff.application.service.ReadStaffIdentityContextService
import com.diid.stayflow.staff.application.service.ReadStaffShiftSpansService
import com.diid.stayflow.staff.application.service.ReadWorkShiftContextService
import com.diid.stayflow.staff.application.service.RequestCreateStaffChallengeService
import com.diid.stayflow.staff.application.service.StaffAccess
import com.diid.stayflow.staff.application.service.StaffCreateMaterial
import com.diid.stayflow.staff.application.service.StartOrResumeWorkShiftService
import com.diid.stayflow.staff.application.service.StopCurrentWorkShiftService
import com.diid.stayflow.staff.application.service.UpdateStaffProfileService
import com.diid.stayflow.staff.application.service.WorkShiftLifecycle
import com.diid.stayflow.staff.application.service.WorkShiftStartFlow
import com.diid.stayflow.staff.domain.port.outbound.OnDutyStaffRepository
import com.diid.stayflow.staff.domain.port.outbound.StaffActivityRepository
import com.diid.stayflow.staff.domain.port.outbound.StaffProfileRepository
import com.diid.stayflow.staff.domain.port.outbound.StaffRosterRepository
import com.diid.stayflow.staff.domain.port.outbound.StaffShiftSpanRepository
import com.diid.stayflow.staff.domain.port.outbound.WorkShiftRepository
import com.diid.stayflow.staff.domain.service.EmployeeRosterPolicy
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.transaction.PlatformTransactionManager
import java.time.Clock

@Configuration(proxyBeanMethods = false)
class StaffApplicationConfiguration {
    @Bean fun monitoringStaff(
        work: StaffUnitOfWork,
        roster: StaffRosterRepository,
        roles: StaffRoleDirectory,
    ): ReadMonitoringStaffUseCase = ReadMonitoringStaffService(work, roster, roles)

    @Bean fun staffShiftSpans(
        work: StaffUnitOfWork,
        shifts: StaffShiftSpanRepository,
    ): ReadStaffShiftSpansUseCase = ReadStaffShiftSpansService(work, shifts)

    @Bean fun myWorkShift(
        work: StaffUnitOfWork,
        access: StaffAccess,
        shifts: WorkShiftRepository,
        start: WorkShiftStartFlow,
        subscription: com.diid.stayflow.staff.application.port.outbound.StaffSubscription,
        clock: Clock,
    ) = MyWorkShiftService(work, access, shifts, start, subscription, clock)

    @Bean fun staffUnitOfWork(manager: PlatformTransactionManager): StaffUnitOfWork = SpringStaffUnitOfWork(manager)

    @Bean fun staffAccess(
        identity: StaffIdentity,
        authorization: StaffAuthorization,
        accommodations: StaffAccommodation,
    ) = StaffAccess(identity, authorization, accommodations)

    @Bean fun staffCreateMaterial() = StaffCreateMaterial()

    @Bean fun workShiftLifecycle(
        shifts: WorkShiftRepository,
        activities: StaffActivityRepository,
        audit: StaffAudit,
    ) = WorkShiftLifecycle(shifts, activities, audit)

    @Bean fun readStaffIdentityContext(
        work: StaffUnitOfWork,
        profiles: StaffProfileRepository,
    ): ReadStaffIdentityContextUseCase = ReadStaffIdentityContextService(work, profiles)

    @Bean fun readWorkShiftContext(
        work: StaffUnitOfWork,
        shifts: WorkShiftRepository,
    ): ReadWorkShiftContextUseCase = ReadWorkShiftContextService(work, shifts)

    @Bean fun workShiftStartFlow(
        profiles: StaffProfileRepository,
        shifts: WorkShiftRepository,
        activities: StaffActivityRepository,
        lifecycle: WorkShiftLifecycle,
        audit: StaffAudit,
        subscription: com.diid.stayflow.staff.application.port.outbound.StaffSubscription,
    ) = WorkShiftStartFlow(profiles, shifts, activities, lifecycle, audit, subscription)

    @Bean fun startOrResumeWorkShift(
        work: StaffUnitOfWork,
        flow: WorkShiftStartFlow,
    ): StartOrResumeWorkShiftUseCase = StartOrResumeWorkShiftService(work, flow)

    @Bean fun closeWorkShift(
        work: StaffUnitOfWork,
        profiles: StaffProfileRepository,
        shifts: WorkShiftRepository,
        lifecycle: WorkShiftLifecycle,
    ): CloseWorkShiftUseCase = CloseWorkShiftService(work, profiles, shifts, lifecycle)

    @Bean fun appendStaffActivity(
        work: StaffUnitOfWork,
        profiles: StaffProfileRepository,
        shifts: WorkShiftRepository,
        activities: StaffActivityRepository,
    ): AppendStaffActivityUseCase = AppendStaffActivityService(work, profiles, shifts, activities)

    @Bean fun createStaff(
        work: StaffUnitOfWork,
        access: StaffAccess,
        authorization: StaffAuthorization,
        credentials: StaffCredentials,
        verification: StaffActionVerification,
        profiles: StaffProfileRepository,
        material: StaffCreateMaterial,
        clock: Clock,
        audit: StaffAudit,
        capacity: com.diid.stayflow.staff.application.port.outbound.StaffCapacity,
        mail: StaffMail,
    ): CreateStaffUseCase =
        CreateStaffService(work, access, authorization, credentials, verification, profiles, material, clock, audit, capacity, mail)

    @Bean fun requestCreateStaffChallenge(
        work: StaffUnitOfWork,
        access: StaffAccess,
        authorization: StaffAuthorization,
        verification: StaffActionVerification,
        material: StaffCreateMaterial,
    ): RequestCreateStaffChallengeUseCase = RequestCreateStaffChallengeService(work, access, authorization, verification, material)

    @Bean fun updateStaffProfile(
        work: StaffUnitOfWork,
        access: StaffAccess,
        profiles: StaffProfileRepository,
        sessions: StaffSessions,
        credentials: StaffCredentials,
        clock: Clock,
        audit: StaffAudit,
    ): UpdateStaffProfileUseCase = UpdateStaffProfileService(work, access, profiles, sessions, credentials, clock, audit)

    @Bean fun changeStaffStatus(
        work: StaffUnitOfWork,
        access: StaffAccess,
        profiles: StaffProfileRepository,
        sessions: StaffSessions,
        clock: Clock,
        audit: StaffAudit,
        capacity: com.diid.stayflow.staff.application.port.outbound.StaffCapacity,
        mail: StaffMail,
    ): ChangeStaffStatusUseCase = ChangeStaffStatusService(work, access, profiles, sessions, clock, audit, capacity, mail)

    @Bean fun staffMail(
        mailer: AfterCommitMailer,
        notices: MailNotices,
    ): StaffMail = EmailStaffMail(mailer, notices)

    @Bean fun onDutyRosterPolicy() = EmployeeRosterPolicy()

    @Bean fun listOnDutyStaff(
        work: StaffUnitOfWork,
        access: StaffAccess,
        staff: OnDutyStaffRepository,
        roles: StaffRoleDirectory,
        clock: Clock,
        policy: EmployeeRosterPolicy,
    ): ListOnDutyStaffUseCase = ListOnDutyStaffService(work, access, staff, roles, clock, policy)

    @Bean fun listStaffRoster(
        work: StaffUnitOfWork,
        access: StaffAccess,
        staff: StaffRosterRepository,
        roles: StaffRoleDirectory,
        clock: Clock,
        policy: EmployeeRosterPolicy,
    ): ListStaffRosterUseCase = ListStaffRosterService(work, access, staff, roles, clock, policy)

    @Bean fun listStaff(
        work: StaffUnitOfWork,
        access: StaffAccess,
        profiles: StaffProfileRepository,
    ): ListStaffUseCase = ListStaffService(work, access, profiles)

    @Bean fun listStaffActivities(
        work: StaffUnitOfWork,
        access: StaffAccess,
        activities: StaffActivityRepository,
        subscription: com.diid.stayflow.staff.application.port.outbound.StaffSubscription,
    ): ListStaffActivitiesUseCase = ListStaffActivitiesService(work, access, activities, subscription)

    @Bean fun stopCurrentWorkShift(
        work: StaffUnitOfWork,
        access: StaffAccess,
        profiles: StaffProfileRepository,
        shifts: WorkShiftRepository,
        lifecycle: WorkShiftLifecycle,
        clock: Clock,
    ): StopCurrentWorkShiftUseCase = StopCurrentWorkShiftService(work, access, profiles, shifts, lifecycle, clock)

    @Bean fun extendCurrentWorkShift(
        work: StaffUnitOfWork,
        access: StaffAccess,
        profiles: StaffProfileRepository,
        shifts: WorkShiftRepository,
        activities: StaffActivityRepository,
        clock: Clock,
        audit: StaffAudit,
        subscription: com.diid.stayflow.staff.application.port.outbound.StaffSubscription,
    ): ExtendCurrentWorkShiftUseCase = ExtendCurrentWorkShiftService(work, access, profiles, shifts, activities, clock, audit, subscription)

    @Bean fun expireDueWorkShifts(
        work: StaffUnitOfWork,
        profiles: StaffProfileRepository,
        shifts: WorkShiftRepository,
        lifecycle: WorkShiftLifecycle,
        failures: StaffExpiryFailures,
        clock: Clock,
    ): ExpireDueWorkShiftsUseCase = ExpireDueWorkShiftsService(work, profiles, shifts, lifecycle, failures, clock)
}
