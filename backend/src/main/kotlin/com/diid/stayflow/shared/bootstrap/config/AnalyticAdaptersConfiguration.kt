package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.analytic.adapter.outbound.crosscontext.AuthenticationAnalyticIdentityAdapter
import com.diid.stayflow.analytic.adapter.outbound.crosscontext.AuthorizationAnalyticAdapter
import com.diid.stayflow.analytic.adapter.outbound.crosscontext.BillingCheckoutPaymentsAdapter
import com.diid.stayflow.analytic.adapter.outbound.crosscontext.BookingAnalyticSubjectAdapter
import com.diid.stayflow.analytic.adapter.outbound.crosscontext.BottleneckAlertAudienceAdapter
import com.diid.stayflow.analytic.adapter.outbound.crosscontext.NotificationBottleneckAlertAdapter
import com.diid.stayflow.analytic.adapter.outbound.crosscontext.ReservationAnalyticAdapter
import com.diid.stayflow.analytic.application.port.outbound.AnalyticAuthorization
import com.diid.stayflow.analytic.application.port.outbound.AnalyticCaseSubjects
import com.diid.stayflow.analytic.application.port.outbound.AnalyticIdentity
import com.diid.stayflow.analytic.application.port.outbound.AnalyticReservationAccess
import com.diid.stayflow.analytic.application.port.outbound.BottleneckAlertAudience
import com.diid.stayflow.analytic.application.port.outbound.BottleneckAlertNotifier
import com.diid.stayflow.analytic.application.port.outbound.CheckoutPayments
import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.authorization.application.port.inbound.ListPermissionHoldersUseCase
import com.diid.stayflow.billing.application.port.inbound.ReadFolioMovementsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadProcessSubjectUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadReservationAccessUseCase
import com.diid.stayflow.notification.application.port.inbound.EnqueueProcessNotificationUseCase
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.staff.application.port.inbound.ReadStaffIdentityContextUseCase
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class AnalyticAdaptersConfiguration {
    @Bean fun analyticIdentity(identities: ReadCurrentIdentityUseCase): AnalyticIdentity = AuthenticationAnalyticIdentityAdapter(identities)

    @Bean fun analyticAuthorization(authorize: AuthorizeActionUseCase): AnalyticAuthorization = AuthorizationAnalyticAdapter(authorize)

    @Bean fun bottleneckAlertAudience(
        properties: ReadAccommodationContextUseCase,
        holders: ListPermissionHoldersUseCase,
        staff: ReadStaffIdentityContextUseCase,
    ): BottleneckAlertAudience = BottleneckAlertAudienceAdapter(properties, holders, staff)

    @Bean fun bottleneckAlertNotifier(enqueue: EnqueueProcessNotificationUseCase): BottleneckAlertNotifier =
        NotificationBottleneckAlertAdapter(enqueue)

    @Bean fun analyticReservationAccess(reservations: ReadReservationAccessUseCase): AnalyticReservationAccess =
        ReservationAnalyticAdapter(reservations)

    @Bean fun analyticCaseSubjects(subjects: ReadProcessSubjectUseCase): AnalyticCaseSubjects = BookingAnalyticSubjectAdapter(subjects)

    @Bean fun checkoutPayments(movements: ReadFolioMovementsUseCase): CheckoutPayments = BillingCheckoutPaymentsAdapter(movements)
}
