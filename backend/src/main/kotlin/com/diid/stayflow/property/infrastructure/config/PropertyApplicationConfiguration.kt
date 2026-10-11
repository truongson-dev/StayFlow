package com.diid.stayflow.property.infrastructure.config

import com.diid.stayflow.property.adapter.outbound.email.EmailPropertyMail
import com.diid.stayflow.property.adapter.outbound.transaction.SpringPropertyUnitOfWork
import com.diid.stayflow.property.application.port.inbound.ActivateRoomUseCase
import com.diid.stayflow.property.application.port.inbound.ChangeAccommodationAvailabilityUseCase
import com.diid.stayflow.property.application.port.inbound.CountAgencyClientsUseCase
import com.diid.stayflow.property.application.port.inbound.CreateAccommodationUseCase
import com.diid.stayflow.property.application.port.inbound.CreateFloorUseCase
import com.diid.stayflow.property.application.port.inbound.CreateRoomStatusUseCase
import com.diid.stayflow.property.application.port.inbound.CreateRoomTypeUseCase
import com.diid.stayflow.property.application.port.inbound.CreateRoomUseCase
import com.diid.stayflow.property.application.port.inbound.DeleteFloorUseCase
import com.diid.stayflow.property.application.port.inbound.DeleteRoomStatusUseCase
import com.diid.stayflow.property.application.port.inbound.DeleteRoomTypeUseCase
import com.diid.stayflow.property.application.port.inbound.DeleteRoomUseCase
import com.diid.stayflow.property.application.port.inbound.EnsureRoomOccupiedUseCase
import com.diid.stayflow.property.application.port.inbound.ListAccommodationsUseCase
import com.diid.stayflow.property.application.port.inbound.ListCatalogUseCase
import com.diid.stayflow.property.application.port.inbound.ListFloorsUseCase
import com.diid.stayflow.property.application.port.inbound.ListOwnedAccommodationIdsUseCase
import com.diid.stayflow.property.application.port.inbound.ListRoomStatusesUseCase
import com.diid.stayflow.property.application.port.inbound.ListRoomTypesUseCase
import com.diid.stayflow.property.application.port.inbound.ListRoomsUseCase
import com.diid.stayflow.property.application.port.inbound.MarkRoomDirtyUseCase
import com.diid.stayflow.property.application.port.inbound.MarkRoomReadyUseCase
import com.diid.stayflow.property.application.port.inbound.MarkRoomVacantUseCase
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationOwnerUseCase
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationPmsModeUseCase
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationUseCase
import com.diid.stayflow.property.application.port.inbound.ReadActiveRoomCountUseCase
import com.diid.stayflow.property.application.port.inbound.ReadFloorUseCase
import com.diid.stayflow.property.application.port.inbound.ReadRoomAvailabilityFactsUseCase
import com.diid.stayflow.property.application.port.inbound.ReadRoomContextUseCase
import com.diid.stayflow.property.application.port.inbound.ReadRoomOutOfOrderFactsUseCase
import com.diid.stayflow.property.application.port.inbound.ReadRoomStatusUseCase
import com.diid.stayflow.property.application.port.inbound.ReadRoomTypeFactsUseCase
import com.diid.stayflow.property.application.port.inbound.ReadRoomTypeUseCase
import com.diid.stayflow.property.application.port.inbound.ReadRoomUseCase
import com.diid.stayflow.property.application.port.inbound.ReadScopedRoomContextUseCase
import com.diid.stayflow.property.application.port.inbound.RequestActivateRoomChallengeUseCase
import com.diid.stayflow.property.application.port.inbound.RequestAvailabilityChallengeUseCase
import com.diid.stayflow.property.application.port.inbound.RequestDeleteFloorChallengeUseCase
import com.diid.stayflow.property.application.port.inbound.RequestDeleteRoomChallengeUseCase
import com.diid.stayflow.property.application.port.inbound.RequestDeleteRoomStatusChallengeUseCase
import com.diid.stayflow.property.application.port.inbound.RequestDeleteRoomTypeChallengeUseCase
import com.diid.stayflow.property.application.port.inbound.TransferAgencyClientsUseCase
import com.diid.stayflow.property.application.port.inbound.UpdateAccommodationUseCase
import com.diid.stayflow.property.application.port.inbound.UpdateFloorUseCase
import com.diid.stayflow.property.application.port.inbound.UpdateRoomStatusUseCase
import com.diid.stayflow.property.application.port.inbound.UpdateRoomTypeUseCase
import com.diid.stayflow.property.application.port.inbound.UpdateRoomUseCase
import com.diid.stayflow.property.application.port.inbound.UpsertFloorUseCase
import com.diid.stayflow.property.application.port.inbound.UpsertRoomTypeUseCase
import com.diid.stayflow.property.application.port.inbound.UpsertRoomUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyActionVerification
import com.diid.stayflow.property.application.port.outbound.PropertyAgencyAssignments
import com.diid.stayflow.property.application.port.outbound.PropertyAgencyContacts
import com.diid.stayflow.property.application.port.outbound.PropertyAudit
import com.diid.stayflow.property.application.port.outbound.PropertyAuthorization
import com.diid.stayflow.property.application.port.outbound.PropertyBusinessDays
import com.diid.stayflow.property.application.port.outbound.PropertyChannels
import com.diid.stayflow.property.application.port.outbound.PropertyCleaningTasks
import com.diid.stayflow.property.application.port.outbound.PropertyCustomerAccounts
import com.diid.stayflow.property.application.port.outbound.PropertyIdentity
import com.diid.stayflow.property.application.port.outbound.PropertyMail
import com.diid.stayflow.property.application.port.outbound.PropertyReservations
import com.diid.stayflow.property.application.port.outbound.PropertyStaffActivity
import com.diid.stayflow.property.application.port.outbound.PropertySubscriptionCover
import com.diid.stayflow.property.application.port.outbound.PropertyUnitOfWork
import com.diid.stayflow.property.application.service.ActivateRoomService
import com.diid.stayflow.property.application.service.CatalogIntegrity
import com.diid.stayflow.property.application.service.CatalogWorkflow
import com.diid.stayflow.property.application.service.ChangeAccommodationAvailabilityService
import com.diid.stayflow.property.application.service.CountAgencyClientsService
import com.diid.stayflow.property.application.service.CreateAccommodationService
import com.diid.stayflow.property.application.service.CreateFloorService
import com.diid.stayflow.property.application.service.CreateRoomService
import com.diid.stayflow.property.application.service.CreateRoomStatusService
import com.diid.stayflow.property.application.service.CreateRoomTypeService
import com.diid.stayflow.property.application.service.DeleteFloorService
import com.diid.stayflow.property.application.service.DeleteRoomService
import com.diid.stayflow.property.application.service.DeleteRoomStatusService
import com.diid.stayflow.property.application.service.DeleteRoomTypeService
import com.diid.stayflow.property.application.service.EnsureRoomOccupiedService
import com.diid.stayflow.property.application.service.ListAccommodationsService
import com.diid.stayflow.property.application.service.ListCatalogService
import com.diid.stayflow.property.application.service.ListFloorsService
import com.diid.stayflow.property.application.service.ListOwnedAccommodationIdsService
import com.diid.stayflow.property.application.service.ListRoomStatusesService
import com.diid.stayflow.property.application.service.ListRoomTypesService
import com.diid.stayflow.property.application.service.ListRoomsService
import com.diid.stayflow.property.application.service.MarkRoomDirtyService
import com.diid.stayflow.property.application.service.MarkRoomReadyService
import com.diid.stayflow.property.application.service.MarkRoomVacantService
import com.diid.stayflow.property.application.service.PropertyAccess
import com.diid.stayflow.property.application.service.PropertyActionMaterial
import com.diid.stayflow.property.application.service.ReadAccommodationContextService
import com.diid.stayflow.property.application.service.ReadAccommodationOwnerService
import com.diid.stayflow.property.application.service.ReadAccommodationPmsModeService
import com.diid.stayflow.property.application.service.ReadAccommodationService
import com.diid.stayflow.property.application.service.ReadActiveRoomCountService
import com.diid.stayflow.property.application.service.ReadFloorService
import com.diid.stayflow.property.application.service.ReadRoomAvailabilityFactsService
import com.diid.stayflow.property.application.service.ReadRoomContextService
import com.diid.stayflow.property.application.service.ReadRoomOutOfOrderFactsService
import com.diid.stayflow.property.application.service.ReadRoomService
import com.diid.stayflow.property.application.service.ReadRoomStatusService
import com.diid.stayflow.property.application.service.ReadRoomTypeFactsService
import com.diid.stayflow.property.application.service.ReadRoomTypeService
import com.diid.stayflow.property.application.service.ReadScopedRoomContextService
import com.diid.stayflow.property.application.service.RequestActivateRoomChallengeService
import com.diid.stayflow.property.application.service.RequestAvailabilityChallengeService
import com.diid.stayflow.property.application.service.RequestDeleteFloorChallengeService
import com.diid.stayflow.property.application.service.RequestDeleteRoomChallengeService
import com.diid.stayflow.property.application.service.RequestDeleteRoomStatusChallengeService
import com.diid.stayflow.property.application.service.RequestDeleteRoomTypeChallengeService
import com.diid.stayflow.property.application.service.TransferAgencyClientsService
import com.diid.stayflow.property.application.service.UpdateAccommodationService
import com.diid.stayflow.property.application.service.UpdateFloorService
import com.diid.stayflow.property.application.service.UpdateRoomService
import com.diid.stayflow.property.application.service.UpdateRoomStatusService
import com.diid.stayflow.property.application.service.UpdateRoomTypeService
import com.diid.stayflow.property.application.service.UpsertFloorService
import com.diid.stayflow.property.application.service.UpsertRoomService
import com.diid.stayflow.property.application.service.UpsertRoomTypeService
import com.diid.stayflow.property.domain.port.outbound.AccommodationRepository
import com.diid.stayflow.property.domain.port.outbound.FloorRepository
import com.diid.stayflow.property.domain.port.outbound.RoomRepository
import com.diid.stayflow.property.domain.port.outbound.RoomStatusRepository
import com.diid.stayflow.property.domain.port.outbound.RoomTypeRepository
import com.diid.stayflow.property.domain.service.CatalogPolicy
import com.diid.stayflow.property.domain.service.PropertyAccessPolicy
import com.diid.stayflow.shared.infrastructure.mail.AfterCommitMailer
import com.diid.stayflow.shared.infrastructure.mail.MailNotices
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.transaction.PlatformTransactionManager
import java.time.Clock

@Configuration(proxyBeanMethods = false)
class PropertyApplicationConfiguration {
    @Bean fun countAgencyClients(
        work: PropertyUnitOfWork,
        repository: AccommodationRepository,
    ): CountAgencyClientsUseCase = CountAgencyClientsService(work, repository)

    @Bean fun transferAgencyClients(
        work: PropertyUnitOfWork,
        repository: AccommodationRepository,
        customers: PropertyCustomerAccounts,
        agencies: PropertyAgencyContacts,
        mail: PropertyMail,
        clock: Clock,
    ): TransferAgencyClientsUseCase = TransferAgencyClientsService(work, repository, customers, agencies, mail, clock)

    @Bean fun listOwnedAccommodationIds(
        work: PropertyUnitOfWork,
        properties: AccommodationRepository,
    ): ListOwnedAccommodationIdsUseCase = ListOwnedAccommodationIdsService(work, properties)

    @Bean fun propertyMail(
        mailer: AfterCommitMailer,
        notices: MailNotices,
    ): PropertyMail = EmailPropertyMail(mailer, notices)

    @Bean fun propertyUnitOfWork(manager: PlatformTransactionManager): PropertyUnitOfWork = SpringPropertyUnitOfWork(manager)

    @Bean fun catalogPolicy() = CatalogPolicy()

    @Bean fun propertyAccessPolicy() = PropertyAccessPolicy()

    @Bean fun propertyAccess(
        permissions: PropertyAuthorization,
        repository: AccommodationRepository,
        policy: PropertyAccessPolicy,
    ) = PropertyAccess(permissions, repository, policy)

    @Bean fun propertyActionMaterial() = PropertyActionMaterial()

    @Bean fun catalogIntegrity(
        floors: FloorRepository,
        types: RoomTypeRepository,
        statuses: RoomStatusRepository,
        rooms: RoomRepository,
        reservations: PropertyReservations,
        policy: CatalogPolicy,
    ) = CatalogIntegrity(floors, types, statuses, rooms, reservations, policy)

    @Bean fun catalogWorkflow(
        work: PropertyUnitOfWork,
        access: PropertyAccess,
        integrity: CatalogIntegrity,
        verification: PropertyActionVerification,
        material: PropertyActionMaterial,
        clock: Clock,
        policy: CatalogPolicy,
        activity: PropertyStaffActivity,
        cleaning: PropertyCleaningTasks,
        capacity: com.diid.stayflow.property.application.port.outbound.PropertyCapacity,
    ) = CatalogWorkflow(work, access, integrity, verification, material, clock, policy, activity, cleaning, capacity)

    @Bean fun readAccommodationContext(
        work: PropertyUnitOfWork,
        repository: AccommodationRepository,
    ): ReadAccommodationContextUseCase = ReadAccommodationContextService(work, repository)

    @Bean fun readAccommodationPmsMode(
        work: PropertyUnitOfWork,
        repository: AccommodationRepository,
    ): ReadAccommodationPmsModeUseCase = ReadAccommodationPmsModeService(work, repository)

    @Bean fun readRoomAvailabilityFacts(
        work: PropertyUnitOfWork,
        rooms: RoomRepository,
        statuses: RoomStatusRepository,
    ): ReadRoomAvailabilityFactsUseCase = ReadRoomAvailabilityFactsService(work, rooms, statuses)

    @Bean fun readRoomOutOfOrderFacts(
        work: PropertyUnitOfWork,
        rooms: RoomRepository,
    ): ReadRoomOutOfOrderFactsUseCase = ReadRoomOutOfOrderFactsService(work, rooms)

    @Bean fun readRoomTypeFacts(
        work: PropertyUnitOfWork,
        types: RoomTypeRepository,
    ): ReadRoomTypeFactsUseCase = ReadRoomTypeFactsService(work, types)

    @Bean fun readScopedRoomContext(
        work: PropertyUnitOfWork,
        accommodations: AccommodationRepository,
        rooms: RoomRepository,
    ): ReadScopedRoomContextUseCase = ReadScopedRoomContextService(work, accommodations, rooms)

    @Bean fun markRoomDirty(
        work: PropertyUnitOfWork,
        accommodations: AccommodationRepository,
        rooms: RoomRepository,
        statuses: RoomStatusRepository,
        clock: Clock,
        audit: PropertyAudit,
    ): MarkRoomDirtyUseCase = MarkRoomDirtyService(work, accommodations, rooms, statuses, clock, audit)

    @Bean fun markRoomVacant(
        work: PropertyUnitOfWork,
        accommodations: AccommodationRepository,
        rooms: RoomRepository,
        statuses: RoomStatusRepository,
        clock: Clock,
        audit: PropertyAudit,
    ): MarkRoomVacantUseCase = MarkRoomVacantService(work, accommodations, rooms, statuses, clock, audit)

    @Bean fun markRoomReady(
        work: PropertyUnitOfWork,
        accommodations: AccommodationRepository,
        rooms: RoomRepository,
        statuses: RoomStatusRepository,
        clock: Clock,
        audit: PropertyAudit,
    ): MarkRoomReadyUseCase = MarkRoomReadyService(work, accommodations, rooms, statuses, clock, audit)

    @Bean fun ensureRoomOccupied(
        work: PropertyUnitOfWork,
        accommodations: AccommodationRepository,
        rooms: RoomRepository,
        statuses: RoomStatusRepository,
        clock: Clock,
        audit: PropertyAudit,
    ): EnsureRoomOccupiedUseCase = EnsureRoomOccupiedService(work, accommodations, rooms, statuses, clock, audit)

    @Bean fun readRoomContext(
        work: PropertyUnitOfWork,
        repository: RoomRepository,
    ): ReadRoomContextUseCase = ReadRoomContextService(work, repository)

    @Bean fun createAccommodation(
        work: PropertyUnitOfWork,
        access: PropertyAccess,
        repository: AccommodationRepository,
        clock: Clock,
        customers: PropertyCustomerAccounts,
        statuses: RoomStatusRepository,
        channels: PropertyChannels,
        assignments: PropertyAgencyAssignments,
        businessDays: PropertyBusinessDays,
        subscriptionCover: PropertySubscriptionCover,
        agencies: PropertyAgencyContacts,
        mail: PropertyMail,
    ): CreateAccommodationUseCase =
        CreateAccommodationService(
            work,
            access,
            repository,
            clock,
            customers,
            statuses,
            channels,
            assignments,
            businessDays,
            subscriptionCover,
            agencies,
            mail,
        )

    @Bean fun updateAccommodation(
        work: PropertyUnitOfWork,
        access: PropertyAccess,
        repository: AccommodationRepository,
        clock: Clock,
        activity: PropertyStaffActivity,
    ): UpdateAccommodationUseCase = UpdateAccommodationService(work, access, repository, clock, activity)

    @Bean fun readAccommodation(
        work: PropertyUnitOfWork,
        access: PropertyAccess,
    ): ReadAccommodationUseCase = ReadAccommodationService(work, access)

    @Bean fun readAccommodationOwner(
        work: PropertyUnitOfWork,
        access: PropertyAccess,
        customers: PropertyCustomerAccounts,
    ): ReadAccommodationOwnerUseCase = ReadAccommodationOwnerService(work, access, customers)

    @Bean fun listAccommodations(
        work: PropertyUnitOfWork,
        access: PropertyAccess,
        repository: AccommodationRepository,
        customers: PropertyCustomerAccounts,
    ): ListAccommodationsUseCase = ListAccommodationsService(work, access, repository, customers)

    @Bean fun requestAvailabilityChallenge(
        work: PropertyUnitOfWork,
        access: PropertyAccess,
        verification: PropertyActionVerification,
        material: PropertyActionMaterial,
        clock: Clock,
    ): RequestAvailabilityChallengeUseCase = RequestAvailabilityChallengeService(work, access, verification, material, clock)

    @Bean fun changeAccommodationAvailability(
        work: PropertyUnitOfWork,
        access: PropertyAccess,
        repository: AccommodationRepository,
        verification: PropertyActionVerification,
        material: PropertyActionMaterial,
        customers: PropertyCustomerAccounts,
        agencies: PropertyAgencyContacts,
        mail: PropertyMail,
        clock: Clock,
    ): ChangeAccommodationAvailabilityUseCase =
        ChangeAccommodationAvailabilityService(work, access, repository, verification, material, customers, agencies, mail, clock)

    @Bean fun createFloor(
        workflow: CatalogWorkflow,
        repository: FloorRepository,
    ): CreateFloorUseCase = CreateFloorService(workflow, repository)

    @Bean fun updateFloor(
        workflow: CatalogWorkflow,
        repository: FloorRepository,
    ): UpdateFloorUseCase = UpdateFloorService(workflow, repository)

    @Bean fun readFloor(
        workflow: CatalogWorkflow,
        repository: FloorRepository,
    ): ReadFloorUseCase = ReadFloorService(workflow, repository)

    @Bean fun listFloors(
        workflow: CatalogWorkflow,
        repository: FloorRepository,
    ): ListFloorsUseCase = ListFloorsService(workflow, repository)

    @Bean fun requestDeleteFloorChallenge(
        workflow: CatalogWorkflow,
        repository: FloorRepository,
    ): RequestDeleteFloorChallengeUseCase = RequestDeleteFloorChallengeService(workflow, repository)

    @Bean fun deleteFloor(
        workflow: CatalogWorkflow,
        repository: FloorRepository,
    ): DeleteFloorUseCase = DeleteFloorService(workflow, repository)

    @Bean fun createRoomType(
        workflow: CatalogWorkflow,
        repository: RoomTypeRepository,
    ): CreateRoomTypeUseCase = CreateRoomTypeService(workflow, repository)

    @Bean fun updateRoomType(
        workflow: CatalogWorkflow,
        repository: RoomTypeRepository,
    ): UpdateRoomTypeUseCase = UpdateRoomTypeService(workflow, repository)

    @Bean fun readRoomType(
        workflow: CatalogWorkflow,
        repository: RoomTypeRepository,
    ): ReadRoomTypeUseCase = ReadRoomTypeService(workflow, repository)

    @Bean fun listRoomTypes(
        workflow: CatalogWorkflow,
        repository: RoomTypeRepository,
    ): ListRoomTypesUseCase = ListRoomTypesService(workflow, repository)

    @Bean fun requestDeleteRoomTypeChallenge(
        workflow: CatalogWorkflow,
        repository: RoomTypeRepository,
    ): RequestDeleteRoomTypeChallengeUseCase = RequestDeleteRoomTypeChallengeService(workflow, repository)

    @Bean fun deleteRoomType(
        workflow: CatalogWorkflow,
        repository: RoomTypeRepository,
    ): DeleteRoomTypeUseCase = DeleteRoomTypeService(workflow, repository)

    @Bean fun createRoomStatus(
        workflow: CatalogWorkflow,
        repository: RoomStatusRepository,
    ): CreateRoomStatusUseCase = CreateRoomStatusService(workflow, repository)

    @Bean fun updateRoomStatus(
        workflow: CatalogWorkflow,
        repository: RoomStatusRepository,
    ): UpdateRoomStatusUseCase = UpdateRoomStatusService(workflow, repository)

    @Bean fun readRoomStatus(
        workflow: CatalogWorkflow,
        repository: RoomStatusRepository,
    ): ReadRoomStatusUseCase = ReadRoomStatusService(workflow, repository)

    @Bean fun listRoomStatuses(
        workflow: CatalogWorkflow,
        repository: RoomStatusRepository,
    ): ListRoomStatusesUseCase = ListRoomStatusesService(workflow, repository)

    @Bean fun requestDeleteRoomStatusChallenge(
        workflow: CatalogWorkflow,
        repository: RoomStatusRepository,
    ): RequestDeleteRoomStatusChallengeUseCase = RequestDeleteRoomStatusChallengeService(workflow, repository)

    @Bean fun deleteRoomStatus(
        workflow: CatalogWorkflow,
        repository: RoomStatusRepository,
    ): DeleteRoomStatusUseCase = DeleteRoomStatusService(workflow, repository)

    @Bean fun createRoom(
        workflow: CatalogWorkflow,
        repository: RoomRepository,
    ): CreateRoomUseCase = CreateRoomService(workflow, repository)

    @Bean fun updateRoom(
        workflow: CatalogWorkflow,
        repository: RoomRepository,
    ): UpdateRoomUseCase = UpdateRoomService(workflow, repository)

    @Bean fun readRoom(
        workflow: CatalogWorkflow,
        repository: RoomRepository,
    ): ReadRoomUseCase = ReadRoomService(workflow, repository)

    @Bean fun listRooms(
        workflow: CatalogWorkflow,
        repository: RoomRepository,
    ): ListRoomsUseCase = ListRoomsService(workflow, repository)

    @Bean fun requestDeleteRoomChallenge(
        workflow: CatalogWorkflow,
        repository: RoomRepository,
    ): RequestDeleteRoomChallengeUseCase = RequestDeleteRoomChallengeService(workflow, repository)

    @Bean fun deleteRoom(
        workflow: CatalogWorkflow,
        repository: RoomRepository,
    ): DeleteRoomUseCase = DeleteRoomService(workflow, repository)

    @Bean fun requestActivateRoomChallenge(
        workflow: CatalogWorkflow,
        repository: RoomRepository,
    ): RequestActivateRoomChallengeUseCase = RequestActivateRoomChallengeService(workflow, repository)

    @Bean fun activateRoom(
        workflow: CatalogWorkflow,
        repository: RoomRepository,
    ): ActivateRoomUseCase = ActivateRoomService(workflow, repository)

    @Bean
    fun activeRoomCount(
        work: PropertyUnitOfWork,
        rooms: RoomRepository,
    ): ReadActiveRoomCountUseCase = ReadActiveRoomCountService(work, rooms)

    @Bean fun listCatalog(
        identity: PropertyIdentity,
        floors: ListFloorsUseCase,
        roomTypes: ListRoomTypesUseCase,
        rooms: ListRoomsUseCase,
        statuses: ListRoomStatusesUseCase,
    ): ListCatalogUseCase = ListCatalogService(identity, floors, roomTypes, rooms, statuses)

    @Bean fun upsertFloor(
        identity: PropertyIdentity,
        create: CreateFloorUseCase,
        update: UpdateFloorUseCase,
    ): UpsertFloorUseCase = UpsertFloorService(identity, create, update)

    @Bean fun upsertRoomType(
        identity: PropertyIdentity,
        create: CreateRoomTypeUseCase,
        update: UpdateRoomTypeUseCase,
    ): UpsertRoomTypeUseCase = UpsertRoomTypeService(identity, create, update)

    @Bean fun upsertRoom(
        identity: PropertyIdentity,
        create: CreateRoomUseCase,
        update: UpdateRoomUseCase,
    ): UpsertRoomUseCase = UpsertRoomService(identity, create, update)
}
