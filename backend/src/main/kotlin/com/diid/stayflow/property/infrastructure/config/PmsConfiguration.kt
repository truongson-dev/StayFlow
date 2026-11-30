package com.diid.stayflow.property.infrastructure.config

import com.diid.stayflow.property.adapter.inbound.web.mapper.PmsWebMapper
import com.diid.stayflow.property.application.port.inbound.ReadPmsHoldsUseCase
import com.diid.stayflow.property.application.port.inbound.ReadPmsSyncStatusUseCase
import com.diid.stayflow.property.application.port.inbound.ReconcilePmsRoomStatusesUseCase
import com.diid.stayflow.property.application.port.inbound.RequestPmsProfileChallengeUseCase
import com.diid.stayflow.property.application.port.inbound.SelectPmsProfileUseCase
import com.diid.stayflow.property.application.port.inbound.SyncPmsHotelUseCase
import com.diid.stayflow.property.application.port.inbound.SyncPmsRoomTypesUseCase
import com.diid.stayflow.property.application.port.inbound.SyncPmsRoomsUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyActionVerification
import com.diid.stayflow.property.application.port.outbound.PropertyBusinessDays
import com.diid.stayflow.property.application.port.outbound.PropertyNativeMoney
import com.diid.stayflow.property.application.port.outbound.PropertyPmsCheckout
import com.diid.stayflow.property.application.port.outbound.PropertyPmsOccupancy
import com.diid.stayflow.property.application.port.outbound.PropertyPmsRecipes
import com.diid.stayflow.property.application.port.outbound.PropertyPmsStays
import com.diid.stayflow.property.application.port.outbound.PropertyStaffActivity
import com.diid.stayflow.property.application.port.outbound.PropertyStayReferences
import com.diid.stayflow.property.application.port.outbound.PropertyUnitOfWork
import com.diid.stayflow.property.application.service.CatalogIntegrity
import com.diid.stayflow.property.application.service.PmsCatalogWriter
import com.diid.stayflow.property.application.service.PmsProfileSelection
import com.diid.stayflow.property.application.service.PmsSyncAccess
import com.diid.stayflow.property.application.service.PropertyAccess
import com.diid.stayflow.property.application.service.PropertyActionMaterial
import com.diid.stayflow.property.application.service.ReadPmsHoldsService
import com.diid.stayflow.property.application.service.ReadPmsSyncStatusService
import com.diid.stayflow.property.application.service.ReconcilePmsRoomStatusesService
import com.diid.stayflow.property.application.service.RequestPmsProfileChallengeService
import com.diid.stayflow.property.application.service.SelectPmsProfileService
import com.diid.stayflow.property.application.service.SyncPmsHotelService
import com.diid.stayflow.property.application.service.SyncPmsRoomTypesService
import com.diid.stayflow.property.application.service.SyncPmsRoomsService
import com.diid.stayflow.property.domain.port.outbound.AccommodationRepository
import com.diid.stayflow.property.domain.port.outbound.FloorRepository
import com.diid.stayflow.property.domain.port.outbound.RoomRepository
import com.diid.stayflow.property.domain.port.outbound.RoomStatusRepository
import com.diid.stayflow.property.domain.port.outbound.RoomTypeRepository
import com.diid.stayflow.property.domain.service.PmsCatalogPolicy
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import java.time.Clock

@Configuration(proxyBeanMethods = false)
class PmsConfiguration {
    @Bean fun pmsCatalogWriter(
        integrity: CatalogIntegrity,
        activity: PropertyStaffActivity,
    ) = PmsCatalogWriter(integrity, activity)

    @Bean fun pmsCatalogPolicy() = PmsCatalogPolicy()

    @Bean fun pmsWebMapper() = PmsWebMapper()

    @Bean fun pmsSyncAccess(
        access: PropertyAccess,
        recipes: PropertyPmsRecipes,
    ) = PmsSyncAccess(access, recipes)

    @Bean fun pmsProfileSelection(
        access: PropertyAccess,
        money: PropertyNativeMoney,
        clock: Clock,
    ) = PmsProfileSelection(access, money, clock)

    @Bean fun requestPmsProfileChallenge(
        work: PropertyUnitOfWork,
        selection: PmsProfileSelection,
        verification: PropertyActionVerification,
        material: PropertyActionMaterial,
    ): RequestPmsProfileChallengeUseCase = RequestPmsProfileChallengeService(work, selection, verification, material)

    @Bean fun selectPmsProfile(
        work: PropertyUnitOfWork,
        selection: PmsProfileSelection,
        hotels: AccommodationRepository,
        verification: PropertyActionVerification,
        material: PropertyActionMaterial,
        activity: PropertyStaffActivity,
        businessDays: PropertyBusinessDays,
    ): SelectPmsProfileUseCase = SelectPmsProfileService(work, selection, hotels, verification, material, activity, businessDays)

    @Bean fun readPmsHolds(
        work: PropertyUnitOfWork,
        selection: PmsProfileSelection,
        rooms: RoomRepository,
        references: PropertyStayReferences,
    ): ReadPmsHoldsUseCase = ReadPmsHoldsService(work, selection, rooms, references)

    @Bean fun syncPmsHotel(
        work: PropertyUnitOfWork,
        access: PmsSyncAccess,
        hotels: AccommodationRepository,
        clock: Clock,
        activity: PropertyStaffActivity,
    ): SyncPmsHotelUseCase = SyncPmsHotelService(work, access, hotels, clock, activity)

    @Bean fun syncPmsTypes(
        work: PropertyUnitOfWork,
        access: PmsSyncAccess,
        types: RoomTypeRepository,
        policy: PmsCatalogPolicy,
        clock: Clock,
        writer: PmsCatalogWriter,
    ): SyncPmsRoomTypesUseCase = SyncPmsRoomTypesService(work, access, types, policy, clock, writer)

    @Bean fun syncPmsRooms(
        work: PropertyUnitOfWork,
        access: PmsSyncAccess,
        rooms: RoomRepository,
        types: RoomTypeRepository,
        floors: FloorRepository,
        statuses: RoomStatusRepository,
        policy: PmsCatalogPolicy,
        clock: Clock,
        writer: PmsCatalogWriter,
        capacity: com.diid.stayflow.property.application.port.outbound.PropertyCapacity,
        hotels: AccommodationRepository,
    ): SyncPmsRoomsUseCase = SyncPmsRoomsService(work, access, rooms, types, floors, statuses, policy, clock, writer, capacity, hotels)

    @Bean fun readPmsSyncStatus(
        work: PropertyUnitOfWork,
        access: PropertyAccess,
    ): ReadPmsSyncStatusUseCase = ReadPmsSyncStatusService(work, access)

    @Bean fun reconcilePmsStatuses(
        work: PropertyUnitOfWork,
        access: PmsSyncAccess,
        rooms: RoomRepository,
        statuses: RoomStatusRepository,
        policy: PmsCatalogPolicy,
        clock: Clock,
        writer: PmsCatalogWriter,
        checkout: PropertyPmsCheckout,
        occupancy: PropertyPmsOccupancy,
        stays: PropertyPmsStays,
    ): ReconcilePmsRoomStatusesUseCase =
        ReconcilePmsRoomStatusesService(work, access, rooms, statuses, policy, clock, writer, checkout, occupancy, stays)
}
