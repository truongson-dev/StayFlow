package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.agency.application.port.inbound.AgencyClientLifecycleUseCase
import com.diid.stayflow.audit.application.port.inbound.RecordAuditEventUseCase
import com.diid.stayflow.authentication.application.port.inbound.ConsumeActionVerificationUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authentication.application.port.inbound.RequestActionVerificationUseCase
import com.diid.stayflow.authentication.application.port.inbound.RequestRoomActivationVerificationUseCase
import com.diid.stayflow.authentication.application.port.inbound.VerifyRoomActivationUseCase
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.billing.application.port.inbound.ReadOpenFoliosUseCase
import com.diid.stayflow.booking.application.port.inbound.FinalizePmsCheckoutUseCase
import com.diid.stayflow.booking.application.port.inbound.HasActiveRoomReservationUseCase
import com.diid.stayflow.booking.application.port.inbound.LockBookingRoomUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadPricedStaysUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadRoomBookingFactsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadRoomWithdrawalUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadStayReferencesUseCase
import com.diid.stayflow.booking.application.port.inbound.RecordPmsOccupancyUseCase
import com.diid.stayflow.finance.application.port.inbound.InitializeBusinessDayUseCase
import com.diid.stayflow.finance.application.port.inbound.ReadDebtFactsUseCase
import com.diid.stayflow.finance.application.port.inbound.ReadOpenCashShiftUseCase
import com.diid.stayflow.pmsautomation.application.port.inbound.ReadConfirmedRecipeUseCase
import com.diid.stayflow.property.adapter.outbound.crosscontext.AgencyPropertyAssignmentsAdapter
import com.diid.stayflow.property.adapter.outbound.crosscontext.AgencyPropertyContactsAdapter
import com.diid.stayflow.property.adapter.outbound.crosscontext.AuthenticationActionAdapter
import com.diid.stayflow.property.adapter.outbound.crosscontext.AuthenticationCustomerAccountsAdapter
import com.diid.stayflow.property.adapter.outbound.crosscontext.AuthenticationIdentityAdapter
import com.diid.stayflow.property.adapter.outbound.crosscontext.AuthorizationPermissionAdapter
import com.diid.stayflow.property.adapter.outbound.crosscontext.FinanceBusinessDaysAdapter
import com.diid.stayflow.property.adapter.outbound.crosscontext.HotelPropertyAuditAdapter
import com.diid.stayflow.property.adapter.outbound.crosscontext.NativeMoneyAdapter
import com.diid.stayflow.property.adapter.outbound.crosscontext.PmsAutomationRecipesAdapter
import com.diid.stayflow.property.adapter.outbound.crosscontext.ReservationCheckoutAdapter
import com.diid.stayflow.property.adapter.outbound.crosscontext.ReservationOccupancyAdapter
import com.diid.stayflow.property.adapter.outbound.crosscontext.ReservationPmsStayAdapter
import com.diid.stayflow.property.adapter.outbound.crosscontext.ReservationUsageAdapter
import com.diid.stayflow.property.adapter.outbound.crosscontext.StaffActivityAdapter
import com.diid.stayflow.property.adapter.outbound.crosscontext.StayReferencesAdapter
import com.diid.stayflow.property.adapter.outbound.crosscontext.TaskPropertyCleaningAdapter
import com.diid.stayflow.property.application.port.outbound.PropertyActionVerification
import com.diid.stayflow.property.application.port.outbound.PropertyAgencyAssignments
import com.diid.stayflow.property.application.port.outbound.PropertyAgencyContacts
import com.diid.stayflow.property.application.port.outbound.PropertyAudit
import com.diid.stayflow.property.application.port.outbound.PropertyAuthorization
import com.diid.stayflow.property.application.port.outbound.PropertyBusinessDays
import com.diid.stayflow.property.application.port.outbound.PropertyCleaningTasks
import com.diid.stayflow.property.application.port.outbound.PropertyCustomerAccounts
import com.diid.stayflow.property.application.port.outbound.PropertyIdentity
import com.diid.stayflow.property.application.port.outbound.PropertyNativeMoney
import com.diid.stayflow.property.application.port.outbound.PropertyPmsCheckout
import com.diid.stayflow.property.application.port.outbound.PropertyPmsOccupancy
import com.diid.stayflow.property.application.port.outbound.PropertyPmsRecipes
import com.diid.stayflow.property.application.port.outbound.PropertyPmsStays
import com.diid.stayflow.property.application.port.outbound.PropertyReservations
import com.diid.stayflow.property.application.port.outbound.PropertyStaffActivity
import com.diid.stayflow.property.application.port.outbound.PropertyStayReferences
import com.diid.stayflow.staff.application.port.inbound.AppendStaffActivityUseCase
import com.diid.stayflow.task.application.port.inbound.ReconcileRoomCleaningUseCase
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

/** Composition root wires only public application contracts; cross-domain mapping stays in consuming adapters. */
@Configuration(proxyBeanMethods = false)
class PropertyAdaptersConfiguration {
    @Bean fun propertyAgencyContacts(
        agencies: com.diid.stayflow.agency.application.port.inbound.ReadAgencyContactsUseCase,
    ): PropertyAgencyContacts = AgencyPropertyContactsAdapter(agencies)

    @Bean fun propertyAgencyAssignments(lifecycle: AgencyClientLifecycleUseCase): PropertyAgencyAssignments =
        AgencyPropertyAssignmentsAdapter(lifecycle)

    @Bean fun propertyAudit(audit: RecordAuditEventUseCase): PropertyAudit = HotelPropertyAuditAdapter(audit)

    @Bean fun propertyBusinessDays(initialize: InitializeBusinessDayUseCase): PropertyBusinessDays = FinanceBusinessDaysAdapter(initialize)

    @Bean fun propertyCleaningTasks(tasks: ReconcileRoomCleaningUseCase): PropertyCleaningTasks = TaskPropertyCleaningAdapter(tasks)

    @Bean fun propertyCustomers(
        create: com.diid.stayflow.authentication.application.port.inbound.CreateOwnerAccountUseCase,
        identities: com.diid.stayflow.authentication.application.port.inbound.ReadActorContextUseCase,
        owners: com.diid.stayflow.authentication.application.port.inbound.ReadOwnerContactsUseCase,
        locks: com.diid.stayflow.authentication.application.port.inbound.LockLoginIdentitiesUseCase,
    ): com.diid.stayflow.property.application.port.outbound.PropertyCustomerAccounts =
        com.diid.stayflow.property.adapter.outbound.crosscontext
            .AuthenticationCustomerAccountsAdapter(create, identities, owners, locks)

    @Bean fun propertyPmsStays(observe: com.diid.stayflow.booking.application.port.inbound.ObservePmsStayUseCase): PropertyPmsStays =
        ReservationPmsStayAdapter(observe)

    @Bean fun propertyPmsOccupancy(occupancy: RecordPmsOccupancyUseCase): PropertyPmsOccupancy = ReservationOccupancyAdapter(occupancy)

    @Bean fun propertyPmsCheckout(checkout: FinalizePmsCheckoutUseCase): PropertyPmsCheckout = ReservationCheckoutAdapter(checkout)

    @Bean fun propertyPmsRecipes(recipes: ReadConfirmedRecipeUseCase): PropertyPmsRecipes = PmsAutomationRecipesAdapter(recipes)

    @Bean fun propertyChannels(
        provision: com.diid.stayflow.communication.application.port.inbound.ProvisionDefaultChannelsUseCase,
    ): com.diid.stayflow.property.application.port.outbound.PropertyChannels =
        com.diid.stayflow.property.adapter.outbound.crosscontext
            .CommunicationChannelsAdapter(provision)

    @Bean fun propertyStaffActivity(
        append: AppendStaffActivityUseCase,
        audit: PropertyAudit,
    ): PropertyStaffActivity = StaffActivityAdapter(append, audit)

    @Bean fun propertyIdentity(
        identities: ReadCurrentIdentityUseCase,
        memberships: com.diid.stayflow.agency.application.port.inbound.ReadAgencyMemberContextUseCase,
    ): PropertyIdentity = AuthenticationIdentityAdapter(identities, memberships)

    @Bean fun propertyAuthorization(
        authorize: AuthorizeActionUseCase,
        admin: com.diid.stayflow.authorization.application.port.inbound.AuthorizeAdminActionUseCase,
        administrators: com.diid.stayflow.authorization.application.port.inbound.AuthorizeTenantAdministrationUseCase,
    ): PropertyAuthorization = AuthorizationPermissionAdapter(authorize, admin, administrators)

    @Bean fun propertyActionVerification(
        request: RequestActionVerificationUseCase,
        consume: ConsumeActionVerificationUseCase,
        requestActivate: RequestRoomActivationVerificationUseCase,
        verifyActivate: VerifyRoomActivationUseCase,
    ): PropertyActionVerification = AuthenticationActionAdapter(request, consume, requestActivate, verifyActivate)

    @Bean fun propertyNativeMoney(
        stays: ReadPricedStaysUseCase,
        folios: ReadOpenFoliosUseCase,
        shift: ReadOpenCashShiftUseCase,
        debts: ReadDebtFactsUseCase,
    ): PropertyNativeMoney = NativeMoneyAdapter(stays, folios, shift, debts)

    @Bean fun propertyStayReferences(references: ReadStayReferencesUseCase): PropertyStayReferences = StayReferencesAdapter(references)

    @Bean fun propertyReservations(
        reservations: HasActiveRoomReservationUseCase,
        locks: LockBookingRoomUseCase,
        withdrawals: ReadRoomWithdrawalUseCase,
        roomBookings: ReadRoomBookingFactsUseCase,
    ): PropertyReservations = ReservationUsageAdapter(reservations, locks, withdrawals, roomBookings)
}
