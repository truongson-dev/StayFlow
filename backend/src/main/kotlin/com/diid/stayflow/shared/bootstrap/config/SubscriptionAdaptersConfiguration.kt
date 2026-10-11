package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.agency.application.port.inbound.ReadAgencyDirectoryUseCase
import com.diid.stayflow.agency.application.port.inbound.ReadAgencyMemberContextUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadActorContextUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeAdminActionUseCase
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.property.application.port.inbound.ReadActiveRoomCountUseCase
import com.diid.stayflow.staff.application.port.inbound.ReadActiveStaffContextUseCase
import com.diid.stayflow.subscription.adapter.outbound.crosscontext.PropertySubscriptionAccessAdapter
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionAccess
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class SubscriptionAdaptersConfiguration {
    @Bean fun guestSubscription(
        subscriptions: com.diid.stayflow.subscription.application.port.inbound.ReadPropertyEntitlementsUseCase,
    ): com.diid.stayflow.guest.application.port.outbound.GuestSubscription =
        com.diid.stayflow.guest.adapter.outbound.crosscontext
            .SubscriptionGuestAdapter(subscriptions)

    @Bean fun staffSubscription(
        subscriptions: com.diid.stayflow.subscription.application.port.inbound.ReadPropertyEntitlementsUseCase,
    ): com.diid.stayflow.staff.application.port.outbound.StaffSubscription =
        com.diid.stayflow.staff.adapter.outbound.crosscontext
            .SubscriptionStaffAdapter(subscriptions)

    @Bean fun analyticSubscription(
        subscriptions: com.diid.stayflow.subscription.application.port.inbound.ReadPropertyEntitlementsUseCase,
    ): com.diid.stayflow.analytic.application.port.outbound.AnalyticSubscription =
        com.diid.stayflow.analytic.adapter.outbound.crosscontext
            .SubscriptionAnalyticAdapter(subscriptions)

    @Bean fun einvoiceSubscription(
        subscriptions: com.diid.stayflow.subscription.application.port.inbound.ReadPropertyEntitlementsUseCase,
    ): com.diid.stayflow.einvoice.application.port.outbound.EinvoiceSubscription =
        com.diid.stayflow.einvoice.adapter.outbound.crosscontext
            .SubscriptionEinvoiceAdapter(subscriptions)

    @Bean fun communicationSubscription(
        subscriptions: com.diid.stayflow.subscription.application.port.inbound.ReadPropertyEntitlementsUseCase,
    ): com.diid.stayflow.communication.application.port.outbound.CommunicationSubscription =
        com.diid.stayflow.communication.adapter.outbound.crosscontext
            .SubscriptionCommunicationAdapter(subscriptions)

    @Bean fun taskSubscription(
        subscriptions: com.diid.stayflow.subscription.application.port.inbound.ReadPropertyEntitlementsUseCase,
    ): com.diid.stayflow.task.application.port.outbound.TaskSubscription =
        com.diid.stayflow.task.adapter.outbound.crosscontext
            .SubscriptionTaskAdapter(subscriptions)

    @Bean fun inventorySubscription(
        subscriptions: com.diid.stayflow.subscription.application.port.inbound.ReadPropertyEntitlementsUseCase,
    ): com.diid.stayflow.inventory.application.port.outbound.InventorySubscription =
        com.diid.stayflow.inventory.adapter.outbound.crosscontext
            .SubscriptionInventoryAdapter(subscriptions)

    @Bean fun bookingSubscription(
        subscriptions: com.diid.stayflow.subscription.application.port.inbound.ReadPropertyEntitlementsUseCase,
    ): com.diid.stayflow.booking.application.port.outbound.BookingSubscription =
        com.diid.stayflow.booking.adapter.outbound.crosscontext
            .SubscriptionBookingAdapter(subscriptions)

    @Bean fun subscriptionUsage(
        properties: ReadAccommodationContextUseCase,
        rooms: ReadActiveRoomCountUseCase,
        staff: ReadActiveStaffContextUseCase,
    ): com.diid.stayflow.subscription.application.port.outbound.SubscriptionUsage =
        com.diid.stayflow.subscription.adapter.outbound.crosscontext
            .PropertySubscriptionUsageAdapter(properties, rooms, staff)

    @Bean fun ownerProperties(
        properties: com.diid.stayflow.property.application.port.inbound.ListOwnedAccommodationIdsUseCase,
    ): com.diid.stayflow.subscription.application.port.outbound.OwnerProperties =
        com.diid.stayflow.subscription.adapter.outbound.crosscontext
            .PropertyOwnerPropertiesAdapter(properties)

    @Bean fun subscriptionReminderDirectory(
        properties: ReadAccommodationContextUseCase,
        accounts: ReadActorContextUseCase,
        agencies: com.diid.stayflow.agency.application.port.inbound.ReadAgencyContactsUseCase,
        admins: com.diid.stayflow.authentication.application.port.inbound.ListActiveAdminContactsUseCase,
    ): com.diid.stayflow.subscription.application.port.outbound.SubscriptionReminderDirectory =
        com.diid.stayflow.subscription.adapter.outbound.crosscontext
            .DirectorySubscriptionReminderAdapter(properties, accounts, agencies, admins)

    @Bean fun subscriptionRequestNotifications(
        agencies: com.diid.stayflow.notification.application.port.inbound.EnqueueAgencyNotificationUseCase,
        admins: com.diid.stayflow.notification.application.port.inbound.EnqueueAdminNotificationUseCase,
    ): com.diid.stayflow.subscription.application.port.outbound.SubscriptionRequestNotifications =
        com.diid.stayflow.subscription.adapter.outbound.crosscontext
            .NotificationSubscriptionRequestAdapter(agencies, admins)

    @Bean fun subscriptionReminderNotices(
        owners: com.diid.stayflow.notification.application.port.inbound.EnqueueSubscriptionExpiringNotificationUseCase,
        agencies: com.diid.stayflow.notification.application.port.inbound.EnqueueAgencyNotificationUseCase,
    ): com.diid.stayflow.subscription.application.port.outbound.SubscriptionReminderNotices =
        com.diid.stayflow.subscription.adapter.outbound.crosscontext
            .NotificationSubscriptionReminderAdapter(owners, agencies)

    @Bean fun propertyCapacity(
        capacity: com.diid.stayflow.subscription.application.port.inbound.EnforceSubscriptionCapacityUseCase,
    ): com.diid.stayflow.property.application.port.outbound.PropertyCapacity =
        com.diid.stayflow.property.adapter.outbound.crosscontext
            .SubscriptionPropertyCapacityAdapter(capacity)

    @Bean fun propertySubscriptionCover(
        subscriptions: com.diid.stayflow.subscription.application.port.inbound.CoverNewPropertyUseCase,
    ): com.diid.stayflow.property.application.port.outbound.PropertySubscriptionCover =
        com.diid.stayflow.property.adapter.outbound.crosscontext
            .SubscriptionPropertyCoverAdapter(subscriptions)

    @Bean fun staffCapacity(
        capacity: com.diid.stayflow.subscription.application.port.inbound.EnforceSubscriptionCapacityUseCase,
    ): com.diid.stayflow.staff.application.port.outbound.StaffCapacity =
        com.diid.stayflow.staff.adapter.outbound.crosscontext
            .SubscriptionStaffCapacityAdapter(capacity)

    @Bean fun notificationSubscription(
        subscriptions: com.diid.stayflow.subscription.application.port.inbound.ReadPropertyEntitlementsUseCase,
    ): com.diid.stayflow.notification.application.port.outbound.NotificationSubscription =
        com.diid.stayflow.notification.adapter.outbound.crosscontext
            .SubscriptionNotificationAdapter(subscriptions)

    @Bean fun supportSubscription(
        subscriptions: com.diid.stayflow.subscription.application.port.inbound.ReadPropertyEntitlementsUseCase,
    ): com.diid.stayflow.support.application.port.outbound.SupportSubscription =
        com.diid.stayflow.support.adapter.outbound.crosscontext
            .SubscriptionSupportAdapter(subscriptions)

    @Bean fun propertyEntitlementReader(
        subscriptions: com.diid.stayflow.subscription.application.port.inbound.ReadPropertyEntitlementsUseCase,
    ): com.diid.stayflow.authorization.application.port.outbound.PropertyEntitlementReader =
        com.diid.stayflow.authorization.adapter.outbound.crosscontext
            .SubscriptionEntitlementAdapter(subscriptions)

    @Bean fun subscriptionAccess(
        identities: ReadCurrentIdentityUseCase,
        accounts: ReadActorContextUseCase,
        properties: ReadAccommodationContextUseCase,
        memberships: ReadAgencyMemberContextUseCase,
        permissions: AuthorizeAdminActionUseCase,
        directory: ReadAgencyDirectoryUseCase,
        rooms: ReadActiveRoomCountUseCase,
        staff: ReadActiveStaffContextUseCase,
        entitlementDefinitions: com.diid.stayflow.authorization.application.port.inbound.ReadPermissionCatalogUseCase,
    ): SubscriptionAccess =
        PropertySubscriptionAccessAdapter(
            identities,
            accounts,
            properties,
            memberships,
            permissions,
            directory,
            rooms,
            staff,
            entitlementDefinitions,
        )
}
