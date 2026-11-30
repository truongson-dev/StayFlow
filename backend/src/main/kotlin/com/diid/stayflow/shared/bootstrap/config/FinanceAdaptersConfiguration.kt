package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.audit.application.port.inbound.RecordAuditEventUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.authorization.application.port.inbound.ListPermissionHoldersUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadBusinessDayBookingFactsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadRoomStayWindowsUseCase
import com.diid.stayflow.configuration.application.port.inbound.ReadPmsPoliciesUseCase
import com.diid.stayflow.finance.adapter.outbound.crosscontext.AuthenticationFinanceIdentityAdapter
import com.diid.stayflow.finance.adapter.outbound.crosscontext.AuthorizationFinanceAdapter
import com.diid.stayflow.finance.adapter.outbound.crosscontext.ConfigurationFinancePoliciesAdapter
import com.diid.stayflow.finance.adapter.outbound.crosscontext.HotelFinanceAuditAdapter
import com.diid.stayflow.finance.adapter.outbound.crosscontext.NotificationDebtReminderAdapter
import com.diid.stayflow.finance.adapter.outbound.crosscontext.OperationalBusinessDayChecksAdapter
import com.diid.stayflow.finance.adapter.outbound.crosscontext.PropertyDebtReminderAudienceAdapter
import com.diid.stayflow.finance.adapter.outbound.crosscontext.PropertyFinanceAdapter
import com.diid.stayflow.finance.adapter.outbound.crosscontext.StaffFinanceAdapter
import com.diid.stayflow.finance.adapter.outbound.crosscontext.TaskFinanceAdapter
import com.diid.stayflow.finance.adapter.outbound.transaction.SnapshotBusinessDayChecks
import com.diid.stayflow.finance.application.port.outbound.DebtReminderAudiences
import com.diid.stayflow.finance.application.port.outbound.DebtReminderNotices
import com.diid.stayflow.finance.application.port.outbound.FinanceAccommodations
import com.diid.stayflow.finance.application.port.outbound.FinanceAudit
import com.diid.stayflow.finance.application.port.outbound.FinanceAuthorization
import com.diid.stayflow.finance.application.port.outbound.FinanceBusinessDayChecks
import com.diid.stayflow.finance.application.port.outbound.FinanceCloserDirectory
import com.diid.stayflow.finance.application.port.outbound.FinanceIdentity
import com.diid.stayflow.finance.application.port.outbound.FinancePolicies
import com.diid.stayflow.finance.application.port.outbound.FinanceTasks
import com.diid.stayflow.notification.application.port.inbound.EnqueueDebtDueNotificationUseCase
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationPmsModeUseCase
import com.diid.stayflow.property.application.port.inbound.ReadRoomAvailabilityFactsUseCase
import com.diid.stayflow.staff.application.port.inbound.ReadOnDutyStaffContextUseCase
import com.diid.stayflow.staff.application.port.inbound.ReadStaffIdentityContextUseCase
import com.diid.stayflow.task.application.port.inbound.ReadTaskOutcomesUseCase
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.transaction.PlatformTransactionManager
import java.time.Clock

@Configuration(proxyBeanMethods = false)
class FinanceAdaptersConfiguration {
    @Bean fun financeAudit(audit: RecordAuditEventUseCase): FinanceAudit = HotelFinanceAuditAdapter(audit)

    @Bean fun financeBusinessDayChecks(
        bookings: ReadBusinessDayBookingFactsUseCase,
        rooms: ReadRoomAvailabilityFactsUseCase,
        stays: ReadRoomStayWindowsUseCase,
        clock: Clock,
        transactions: PlatformTransactionManager,
    ): FinanceBusinessDayChecks =
        SnapshotBusinessDayChecks(OperationalBusinessDayChecksAdapter(bookings, rooms, stays, clock), transactions)

    @Bean fun financeIdentity(identities: ReadCurrentIdentityUseCase): FinanceIdentity = AuthenticationFinanceIdentityAdapter(identities)

    @Bean fun financeAuthorization(authorize: AuthorizeActionUseCase): FinanceAuthorization = AuthorizationFinanceAdapter(authorize)

    @Bean fun financeAccommodations(accommodations: ReadAccommodationPmsModeUseCase): FinanceAccommodations =
        PropertyFinanceAdapter(accommodations)

    @Bean fun financePolicies(policies: ReadPmsPoliciesUseCase): FinancePolicies = ConfigurationFinancePoliciesAdapter(policies)

    @Bean fun financeClosers(
        onDuty: ReadOnDutyStaffContextUseCase,
        holders: ListPermissionHoldersUseCase,
    ): FinanceCloserDirectory = StaffFinanceAdapter(onDuty, holders)

    @Bean fun financeTasks(outcomes: ReadTaskOutcomesUseCase): FinanceTasks = TaskFinanceAdapter(outcomes)

    @Bean fun debtReminderAudiences(
        properties: ReadAccommodationContextUseCase,
        holders: ListPermissionHoldersUseCase,
        staff: ReadStaffIdentityContextUseCase,
    ): DebtReminderAudiences = PropertyDebtReminderAudienceAdapter(properties, holders, staff)

    @Bean fun debtReminderNotices(enqueue: EnqueueDebtDueNotificationUseCase): DebtReminderNotices =
        NotificationDebtReminderAdapter(
            enqueue,
        )
}
