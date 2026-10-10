package com.diid.stayflow.guest.infrastructure.config

import com.diid.stayflow.guest.adapter.inbound.web.PublicCheckinRateLimiter
import com.diid.stayflow.guest.adapter.inbound.web.mapper.GuestWebMapper
import com.diid.stayflow.guest.adapter.inbound.web.request.GuestRequestReader
import com.diid.stayflow.guest.adapter.outbound.persistence.JdbcCheckinGroupRepository
import com.diid.stayflow.guest.adapter.outbound.persistence.JdbcCheckinSubmissionRepository
import com.diid.stayflow.guest.adapter.outbound.persistence.JdbcGuestIdentityRepository
import com.diid.stayflow.guest.adapter.outbound.persistence.JdbcGuestRepository
import com.diid.stayflow.guest.adapter.outbound.persistence.JdbcStayGuestFactsReader
import com.diid.stayflow.guest.adapter.outbound.security.AesGcmPersonalDataProtection
import com.diid.stayflow.guest.adapter.outbound.security.GuestDataProtectionKeys
import com.diid.stayflow.guest.adapter.outbound.security.SecureCheckinGroupSecrets
import com.diid.stayflow.guest.adapter.outbound.transaction.SpringGuestUnitOfWork
import com.diid.stayflow.guest.application.port.inbound.ReadGuestIdentityUseCase
import com.diid.stayflow.guest.application.port.inbound.UpdateGuestUseCase
import com.diid.stayflow.guest.application.port.outbound.CheckinGroupSecrets
import com.diid.stayflow.guest.application.port.outbound.CheckinSubmissionProtection
import com.diid.stayflow.guest.application.port.outbound.GuestAccommodations
import com.diid.stayflow.guest.application.port.outbound.GuestAuthorization
import com.diid.stayflow.guest.application.port.outbound.GuestBookingReferences
import com.diid.stayflow.guest.application.port.outbound.GuestCurrentActor
import com.diid.stayflow.guest.application.port.outbound.GuestDeclarationLinks
import com.diid.stayflow.guest.application.port.outbound.GuestRetentionPolicies
import com.diid.stayflow.guest.application.port.outbound.GuestUnitOfWork
import com.diid.stayflow.guest.application.port.outbound.PersonalDataProtection
import com.diid.stayflow.guest.application.port.outbound.StayGuestFactsReader
import com.diid.stayflow.guest.application.service.CheckinGroupSessions
import com.diid.stayflow.guest.application.service.CorrectGuestIdentityService
import com.diid.stayflow.guest.application.service.CreateCheckinGroupService
import com.diid.stayflow.guest.application.service.CreateGuestService
import com.diid.stayflow.guest.application.service.EnsureGuestProfileService
import com.diid.stayflow.guest.application.service.GuestAccess
import com.diid.stayflow.guest.application.service.GuestBoundary
import com.diid.stayflow.guest.application.service.GuestPeople
import com.diid.stayflow.guest.application.service.GuestProfiles
import com.diid.stayflow.guest.application.service.GuestViews
import com.diid.stayflow.guest.application.service.IdentityRetention
import com.diid.stayflow.guest.application.service.ListGuestsService
import com.diid.stayflow.guest.application.service.MarkCheckinGroupUsedService
import com.diid.stayflow.guest.application.service.PurgeGuestIdentitiesService
import com.diid.stayflow.guest.application.service.ReadBookingIdentityNamesService
import com.diid.stayflow.guest.application.service.ReadCheckinGroupForReceptionService
import com.diid.stayflow.guest.application.service.ReadCheckinGroupService
import com.diid.stayflow.guest.application.service.ReadCheckinLinkService
import com.diid.stayflow.guest.application.service.ReadGuestIdentityService
import com.diid.stayflow.guest.application.service.ReadGuestService
import com.diid.stayflow.guest.application.service.ReadGuestSummariesService
import com.diid.stayflow.guest.application.service.ReadOwnCheckinGroupService
import com.diid.stayflow.guest.application.service.ReadStayGuestFactsService
import com.diid.stayflow.guest.application.service.ReceptionCheckinGroups
import com.diid.stayflow.guest.application.service.RecognizeReturningGuestService
import com.diid.stayflow.guest.application.service.RegisterStayIdentitiesService
import com.diid.stayflow.guest.application.service.ScheduleIdentityPurgeService
import com.diid.stayflow.guest.application.service.SearchGuestIdsService
import com.diid.stayflow.guest.application.service.UpdateGuestService
import com.diid.stayflow.guest.application.service.ViewGuestIdentityService
import com.diid.stayflow.guest.domain.port.outbound.CheckinGroupRepository
import com.diid.stayflow.guest.domain.port.outbound.CheckinSubmissionRepository
import com.diid.stayflow.guest.domain.port.outbound.GuestIdentityRepository
import com.diid.stayflow.guest.domain.port.outbound.GuestRepository
import com.diid.stayflow.guest.domain.service.CheckinGroupRules
import com.diid.stayflow.guest.domain.service.GuestProfileRules
import com.diid.stayflow.guest.domain.service.IdentityMerge
import com.diid.stayflow.guest.domain.service.PersonRules
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.annotation.PropertySource
import org.springframework.core.env.Environment
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.transaction.PlatformTransactionManager
import java.time.Clock

@Configuration(proxyBeanMethods = false)
@PropertySource("classpath:guest.properties")
class GuestBeans {
    @Bean fun guestAuditTrail(
        audit: com.diid.stayflow.guest.application.port.outbound.GuestAudit,
        actors: com.diid.stayflow.guest.application.port.outbound.GuestCurrentActor,
    ) = com.diid.stayflow.guest.application.service
        .GuestAuditTrail(audit, actors)

    @Bean fun guestRepository(
        jdbc: JdbcTemplate,
        protection: PersonalDataProtection,
    ): GuestRepository = JdbcGuestRepository(jdbc, protection)

    @Bean fun guestIdentityRepository(jdbc: JdbcTemplate): GuestIdentityRepository = JdbcGuestIdentityRepository(jdbc)

    @Bean fun checkinGroupRepository(jdbc: JdbcTemplate): CheckinGroupRepository = JdbcCheckinGroupRepository(jdbc)

    @Bean fun guestUnitOfWork(manager: PlatformTransactionManager): GuestUnitOfWork = SpringGuestUnitOfWork(manager)

    @Bean fun personalDataProtection(environment: Environment): AesGcmPersonalDataProtection =
        AesGcmPersonalDataProtection(
            GuestDataProtectionKeys.parse(
                environment.getProperty("guest.data-protection.key-id", ""),
                environment.getProperty("guest.data-protection.key", ""),
                environment.getProperty("guest.data-protection.retired-keys", ""),
                environment.getProperty("guest.identity-hash-key", ""),
            ),
        )

    @Bean fun checkinSubmissionRepository(jdbc: JdbcTemplate): CheckinSubmissionRepository = JdbcCheckinSubmissionRepository(jdbc)

    @Bean fun checkinGroupSecrets(): CheckinGroupSecrets = SecureCheckinGroupSecrets()

    @Bean fun guestProfileRules() = GuestProfileRules()

    @Bean fun guestPersonRules(profiles: GuestProfileRules) = PersonRules(profiles)

    @Bean fun guestIdentityMerge() = IdentityMerge()

    @Bean fun checkinGroupRules() = CheckinGroupRules()

    @Bean fun guestBoundary() = GuestBoundary()

    @Bean fun guestAccess(
        actors: GuestCurrentActor,
        authorization: GuestAuthorization,
        accommodations: GuestAccommodations,
        subscription: com.diid.stayflow.guest.application.port.outbound.GuestSubscription,
    ) = GuestAccess(actors, authorization, accommodations, subscription)

    @Bean fun guestViews(protection: PersonalDataProtection) = GuestViews(protection)

    @Bean fun guestProfiles(repository: GuestRepository) = GuestProfiles(repository)

    @Bean fun guestPeople(protection: PersonalDataProtection) = GuestPeople(protection)

    @Bean fun checkinGroupSessions(
        access: GuestAccess,
        groups: CheckinGroupRepository,
        secrets: CheckinGroupSecrets,
    ) = CheckinGroupSessions(access, groups, secrets)

    @Bean fun receptionCheckinGroups(
        groups: CheckinGroupRepository,
        identities: GuestIdentityRepository,
        views: GuestViews,
    ) = ReceptionCheckinGroups(groups, identities, views)

    @Bean fun listGuests(
        work: GuestUnitOfWork,
        access: GuestAccess,
        repository: GuestRepository,
        views: GuestViews,
        boundary: GuestBoundary,
    ) = ListGuestsService(work, access, repository, views, boundary)

    @Bean fun readGuest(
        work: GuestUnitOfWork,
        access: GuestAccess,
        repository: GuestRepository,
        views: GuestViews,
        boundary: GuestBoundary,
    ) = ReadGuestService(work, access, repository, views, boundary)

    @Bean fun createGuest(
        work: GuestUnitOfWork,
        access: GuestAccess,
        profiles: GuestProfiles,
        rules: GuestProfileRules,
        views: GuestViews,
        clock: Clock,
        audit: com.diid.stayflow.guest.application.service.GuestAuditTrail,
        boundary: GuestBoundary,
    ) = CreateGuestService(work, access, profiles, rules, views, clock, audit, boundary)

    @Bean fun updateGuest(
        work: GuestUnitOfWork,
        access: GuestAccess,
        repository: GuestRepository,
        profiles: GuestProfiles,
        rules: GuestProfileRules,
        views: GuestViews,
        clock: Clock,
        audit: com.diid.stayflow.guest.application.service.GuestAuditTrail,
        boundary: GuestBoundary,
    ) = UpdateGuestService(work, access, repository, profiles, rules, views, clock, audit, boundary)

    @Bean fun ensureGuestProfile(
        work: GuestUnitOfWork,
        access: GuestAccess,
        repository: GuestRepository,
        profiles: GuestProfiles,
        rules: GuestProfileRules,
        clock: Clock,
        audit: com.diid.stayflow.guest.application.service.GuestAuditTrail,
        boundary: GuestBoundary,
    ) = EnsureGuestProfileService(work, access, repository, profiles, rules, clock, audit, boundary)

    @Bean fun readGuestSummaries(
        work: GuestUnitOfWork,
        repository: GuestRepository,
        views: GuestViews,
        boundary: GuestBoundary,
    ) = ReadGuestSummariesService(work, repository, views, boundary)

    @Bean fun stayGuestFactsReader(jdbc: JdbcTemplate): StayGuestFactsReader = JdbcStayGuestFactsReader(jdbc)

    @Bean fun readStayGuestFacts(
        work: GuestUnitOfWork,
        reader: StayGuestFactsReader,
        boundary: GuestBoundary,
    ) = ReadStayGuestFactsService(work, reader, boundary)

    @Bean fun searchGuestIds(
        work: GuestUnitOfWork,
        repository: GuestRepository,
        boundary: GuestBoundary,
    ) = SearchGuestIdsService(work, repository, boundary)

    @Bean fun updateDeclaredPerson(
        work: GuestUnitOfWork,
        access: GuestAccess,
        identities: GuestIdentityRepository,
        groups: CheckinGroupRepository,
        people: GuestPeople,
        rules: PersonRules,
        groupRules: CheckinGroupRules,
        views: GuestViews,
        clock: Clock,
        audit: com.diid.stayflow.guest.application.service.GuestAuditTrail,
        boundary: GuestBoundary,
    ) = com.diid.stayflow.guest.application.service.UpdateDeclaredPersonService(
        work,
        access,
        identities,
        groups,
        people,
        rules,
        groupRules,
        views,
        clock,
        audit,
        boundary,
    )

    @Bean fun readGuestIdentity(
        work: GuestUnitOfWork,
        access: GuestAccess,
        identities: GuestIdentityRepository,
        views: GuestViews,
        boundary: GuestBoundary,
    ) = ReadGuestIdentityService(work, access, identities, views, boundary)

    @Bean fun readCheckinGroup(
        work: GuestUnitOfWork,
        access: GuestAccess,
        reception: ReceptionCheckinGroups,
        groups: CheckinGroupRepository,
        clock: Clock,
        boundary: GuestBoundary,
    ) = ReadCheckinGroupService(work, access, reception, groups, clock, boundary)

    @Bean fun readBookingIdentityNames(
        work: GuestUnitOfWork,
        identities: GuestIdentityRepository,
        protection: PersonalDataProtection,
        boundary: GuestBoundary,
    ) = ReadBookingIdentityNamesService(work, identities, protection, boundary)

    @Bean fun readCheckinLink(
        work: GuestUnitOfWork,
        access: GuestAccess,
        links: GuestDeclarationLinks,
        boundary: GuestBoundary,
    ) = ReadCheckinLinkService(work, access, links, boundary)

    @Bean fun readCheckinGroupForReception(
        work: GuestUnitOfWork,
        reception: ReceptionCheckinGroups,
        boundary: GuestBoundary,
    ) = ReadCheckinGroupForReceptionService(work, reception, boundary)

    @Bean fun viewGuestIdentity(
        read: ReadGuestIdentityUseCase,
        work: GuestUnitOfWork,
        audit: com.diid.stayflow.guest.application.service.GuestAuditTrail,
        clock: Clock,
    ) = ViewGuestIdentityService(read, work, audit, clock)

    @Bean fun correctGuestIdentity(
        work: GuestUnitOfWork,
        access: GuestAccess,
        identities: GuestIdentityRepository,
        guests: GuestRepository,
        people: GuestPeople,
        rules: PersonRules,
        update: UpdateGuestUseCase,
        views: GuestViews,
        clock: Clock,
        audit: com.diid.stayflow.guest.application.service.GuestAuditTrail,
        boundary: GuestBoundary,
    ) = CorrectGuestIdentityService(
        work,
        access,
        identities,
        guests,
        people,
        rules,
        update,
        views,
        clock,
        audit,
        boundary,
    )

    @Bean fun markCheckinGroupUsed(
        work: GuestUnitOfWork,
        groups: CheckinGroupRepository,
        identities: GuestIdentityRepository,
        rules: CheckinGroupRules,
        clock: Clock,
        boundary: GuestBoundary,
    ) = MarkCheckinGroupUsedService(work, groups, identities, rules, clock, boundary)

    @Bean fun identityRetention(
        identities: GuestIdentityRepository,
        bookings: GuestBookingReferences,
        policies: GuestRetentionPolicies,
    ) = IdentityRetention(identities, bookings, policies)

    @Bean fun scheduleIdentityPurge(
        work: GuestUnitOfWork,
        access: GuestAccess,
        identities: GuestIdentityRepository,
        retention: IdentityRetention,
        clock: Clock,
        boundary: GuestBoundary,
    ) = ScheduleIdentityPurgeService(work, access, identities, retention, clock, boundary)

    @Bean fun recognizeReturningGuest(
        work: GuestUnitOfWork,
        identities: GuestIdentityRepository,
        protection: PersonalDataProtection,
        boundary: GuestBoundary,
    ) = RecognizeReturningGuestService(work, identities, protection, boundary)

    @Bean fun registerStayIdentities(
        work: GuestUnitOfWork,
        access: GuestAccess,
        guests: GuestRepository,
        identities: GuestIdentityRepository,
        people: GuestPeople,
        personRules: PersonRules,
        merge: IdentityMerge,
        clock: Clock,
        audit: com.diid.stayflow.guest.application.service.GuestAuditTrail,
        boundary: GuestBoundary,
    ) = RegisterStayIdentitiesService(work, access, guests, identities, people, personRules, merge, clock, audit, boundary)

    @Bean fun purgeGuestIdentities(
        work: GuestUnitOfWork,
        groups: CheckinGroupRepository,
        identities: GuestIdentityRepository,
        retention: IdentityRetention,
        rules: CheckinGroupRules,
        clock: Clock,
        audit: com.diid.stayflow.guest.application.service.GuestAuditTrail,
        submissions: CheckinSubmissionRepository,
    ) = PurgeGuestIdentitiesService(work, groups, identities, retention, rules, clock, audit, submissions)

    @Bean fun createCheckinGroup(
        work: GuestUnitOfWork,
        access: GuestAccess,
        groups: CheckinGroupRepository,
        identities: GuestIdentityRepository,
        policies: GuestRetentionPolicies,
        secrets: CheckinGroupSecrets,
        people: GuestPeople,
        rules: CheckinGroupRules,
        personRules: PersonRules,
        merge: IdentityMerge,
        clock: Clock,
        audit: com.diid.stayflow.guest.application.service.GuestAuditTrail,
        boundary: GuestBoundary,
        roomTypes: com.diid.stayflow.guest.application.port.outbound.GuestRoomTypes,
        submissions: CheckinSubmissionRepository,
        submissionProtection: CheckinSubmissionProtection,
        protection: PersonalDataProtection,
    ) = CreateCheckinGroupService(
        work,
        access,
        groups,
        identities,
        policies,
        secrets,
        people,
        rules,
        personRules,
        merge,
        clock,
        audit,
        boundary,
        roomTypes,
        submissions,
        submissionProtection,
        protection,
    )

    @Bean fun readOwnCheckinGroup(
        work: GuestUnitOfWork,
        sessions: CheckinGroupSessions,
        identities: GuestIdentityRepository,
        views: GuestViews,
        boundary: GuestBoundary,
    ) = ReadOwnCheckinGroupService(work, sessions, identities, views, boundary)

    @Bean fun deleteGuestSensitive(
        work: GuestUnitOfWork,
        access: GuestAccess,
        identities: GuestIdentityRepository,
        guests: GuestRepository,
        people: GuestPeople,
        retention: IdentityRetention,
        clock: Clock,
        audit: com.diid.stayflow.guest.application.service.GuestAuditTrail,
        boundary: GuestBoundary,
    ) = com.diid.stayflow.guest.application.service
        .DeleteGuestSensitiveService(work, access, identities, guests, people, retention, clock, audit, boundary)

    @Bean fun reservationPeople(
        work: GuestUnitOfWork,
        identities: GuestIdentityRepository,
        retention: IdentityRetention,
        clock: Clock,
        boundary: GuestBoundary,
    ) = com.diid.stayflow.guest.application.service
        .ReservationPeopleService(work, identities, retention, clock, boundary)

    @Bean fun readCheckinOptions(
        rules: CheckinGroupRules,
        availability: com.diid.stayflow.guest.application.port.outbound.GuestRoomAvailability,
        work: GuestUnitOfWork,
        access: GuestAccess,
        types: com.diid.stayflow.guest.application.port.outbound.GuestRoomTypes,
        policies: GuestRetentionPolicies,
        clock: Clock,
        boundary: GuestBoundary,
    ) = com.diid.stayflow.guest.application.service
        .ReadCheckinOptionsService(work, access, types, policies, clock, boundary, availability, rules)

    @Bean fun guestRequestReader() = GuestRequestReader()

    @Bean fun guestWebMapper() = GuestWebMapper()

    @Bean fun publicCheckinRateLimiter(
        clock: Clock,
        environment: Environment,
    ) = PublicCheckinRateLimiter(
        clock,
        environment.getRequiredProperty("guest.public.rate-limit.window-seconds", Long::class.java),
        mapOf(
            PublicCheckinRateLimiter.Action.CREATE_GROUP to
                environment.getRequiredProperty("guest.public.rate-limit.create-group", Int::class.java),
        ),
    )
}
