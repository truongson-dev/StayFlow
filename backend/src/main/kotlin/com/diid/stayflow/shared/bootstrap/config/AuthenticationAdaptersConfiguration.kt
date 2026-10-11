package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.agency.application.port.inbound.ReadAgencyDirectoryUseCase
import com.diid.stayflow.agency.application.port.inbound.ReadAgencyLoginProfileUseCase
import com.diid.stayflow.agency.application.port.inbound.ReadAgencyMemberContextUseCase
import com.diid.stayflow.authentication.adapter.outbound.crosscontext.AccountRoleContextsAdapter
import com.diid.stayflow.authentication.adapter.outbound.crosscontext.AgencyAccountProfilesAdapter
import com.diid.stayflow.authentication.adapter.outbound.crosscontext.AuthenticationGuestPushRevocationsAdapter
import com.diid.stayflow.authentication.adapter.outbound.crosscontext.AuthorizationIdentityPermissionsAdapter
import com.diid.stayflow.authentication.adapter.outbound.crosscontext.PropertyAccountAvailabilityAdapter
import com.diid.stayflow.authentication.adapter.outbound.crosscontext.ReservationGuestAccessAdapter
import com.diid.stayflow.authentication.adapter.outbound.crosscontext.StaffAccountProfilesAdapter
import com.diid.stayflow.authentication.adapter.outbound.crosscontext.StaffIdentityProfilesAdapter
import com.diid.stayflow.authentication.adapter.outbound.persistence.IdentityAccountRepository
import com.diid.stayflow.authentication.application.port.outbound.AccountRoleContexts
import com.diid.stayflow.authentication.application.port.outbound.GuestDeviceSessionRevocations
import com.diid.stayflow.authentication.application.port.outbound.IdentityPermissions
import com.diid.stayflow.authentication.application.port.outbound.StaffIdentityProfiles
import com.diid.stayflow.authentication.domain.port.outbound.AccountProfiles
import com.diid.stayflow.authentication.domain.port.outbound.AccountRepository
import com.diid.stayflow.authentication.domain.port.outbound.GuestAccessRepository
import com.diid.stayflow.authentication.domain.port.outbound.LoginIdentityRepository
import com.diid.stayflow.authorization.application.port.inbound.ReadStaffAccessUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadReservationAccessUseCase
import com.diid.stayflow.notification.application.port.inbound.RevokeGuestWebPushSessionUseCase
import com.diid.stayflow.property.application.port.inbound.ListOwnedAccommodationIdsUseCase
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.property.application.port.inbound.ReadRoomContextUseCase
import com.diid.stayflow.staff.application.port.inbound.ReadStaffIdentityContextUseCase
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.annotation.Primary

/** Composition root only: all cross-domain calls and translations stay in the consuming application adapter. */
@Configuration(proxyBeanMethods = false)
class AuthenticationAdaptersConfiguration {
    @Bean fun guestDeviceSessionRevocations(revoke: RevokeGuestWebPushSessionUseCase): GuestDeviceSessionRevocations =
        AuthenticationGuestPushRevocationsAdapter(revoke)

    @Bean fun staffIdentityProfiles(profiles: ReadStaffIdentityContextUseCase): StaffIdentityProfiles =
        StaffIdentityProfilesAdapter(
            profiles,
        )

    @Bean("staffAccountProfiles")
    fun staffAccountProfiles(profiles: StaffIdentityProfiles): AccountProfiles = StaffAccountProfilesAdapter(profiles)

    @Bean("agencyAccountProfiles")
    fun agencyAccountProfiles(read: ReadAgencyLoginProfileUseCase): AccountProfiles = AgencyAccountProfilesAdapter(read)

    @Bean("identityAccounts")
    fun identityAccounts(
        identities: LoginIdentityRepository,
        @Qualifier("ownerAccountProfiles") owners: AccountProfiles,
        @Qualifier("staffAccountProfiles") staff: AccountProfiles,
        @Qualifier("agencyAccountProfiles") agencies: AccountProfiles,
        @Qualifier("adminIdentityAccounts") admins: AccountRepository,
    ): AccountRepository = IdentityAccountRepository(identities, owners, staff, agencies, admins)

    @Bean @Primary
    fun availableIdentityAccounts(
        @Qualifier("identityAccounts") accounts: AccountRepository,
        properties: ReadAccommodationContextUseCase,
        permissions: IdentityPermissions,
    ): AccountRepository = PropertyAccountAvailabilityAdapter(accounts, properties, permissions)

    @Bean fun accountRoleContexts(
        properties: ReadAccommodationContextUseCase,
        ownedHotels: ListOwnedAccommodationIdsUseCase,
        agencyMembers: ReadAgencyMemberContextUseCase,
        agencies: ReadAgencyDirectoryUseCase,
        permissions: IdentityPermissions,
    ): AccountRoleContexts = AccountRoleContextsAdapter(properties, ownedHotels, agencyMembers, agencies, permissions)

    @Bean fun identityPermissions(access: ReadStaffAccessUseCase): IdentityPermissions = AuthorizationIdentityPermissionsAdapter(access)

    @Bean fun guestAccessRepository(
        reservations: ReadReservationAccessUseCase,
        rooms: ReadRoomContextUseCase,
        accommodations: ReadAccommodationContextUseCase,
    ): GuestAccessRepository = ReservationGuestAccessAdapter(reservations, rooms, accommodations)
}
