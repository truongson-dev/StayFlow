package com.diid.stayflow.property.infrastructure.config
import com.diid.stayflow.property.adapter.inbound.web.mapper.AccommodationWebMapper
import com.diid.stayflow.property.adapter.inbound.web.mapper.FloorWebMapper
import com.diid.stayflow.property.adapter.inbound.web.mapper.RoomStatusWebMapper
import com.diid.stayflow.property.adapter.inbound.web.mapper.RoomTypeWebMapper
import com.diid.stayflow.property.adapter.inbound.web.mapper.RoomWebMapper
import com.diid.stayflow.property.adapter.outbound.persistence.JpaAccommodationRepository
import com.diid.stayflow.property.adapter.outbound.persistence.JpaFloorRepository
import com.diid.stayflow.property.adapter.outbound.persistence.JpaRoomRepository
import com.diid.stayflow.property.adapter.outbound.persistence.JpaRoomStatusRepository
import com.diid.stayflow.property.adapter.outbound.persistence.JpaRoomTypeRepository
import com.diid.stayflow.property.adapter.outbound.persistence.SpringDataAccommodationRepository
import com.diid.stayflow.property.adapter.outbound.persistence.SpringDataFloorRepository
import com.diid.stayflow.property.adapter.outbound.persistence.SpringDataRoomRepository
import com.diid.stayflow.property.adapter.outbound.persistence.SpringDataRoomStatusRepository
import com.diid.stayflow.property.adapter.outbound.persistence.SpringDataRoomTypeRepository
import com.diid.stayflow.property.adapter.outbound.persistence.mapper.AccommodationPersistenceMapper
import com.diid.stayflow.property.adapter.outbound.persistence.mapper.FloorPersistenceMapper
import com.diid.stayflow.property.adapter.outbound.persistence.mapper.RoomPersistenceMapper
import com.diid.stayflow.property.adapter.outbound.persistence.mapper.RoomStatusPersistenceMapper
import com.diid.stayflow.property.adapter.outbound.persistence.mapper.RoomTypePersistenceMapper
import com.diid.stayflow.property.domain.port.outbound.AccommodationRepository
import com.diid.stayflow.property.domain.port.outbound.FloorRepository
import com.diid.stayflow.property.domain.port.outbound.RoomRepository
import com.diid.stayflow.property.domain.port.outbound.RoomStatusRepository
import com.diid.stayflow.property.domain.port.outbound.RoomTypeRepository
import jakarta.persistence.EntityManager
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class PropertyPersistenceConfiguration {
    @Bean fun accommodationPersistenceMapper() = AccommodationPersistenceMapper()

    @Bean fun accommodationWebMapper() = AccommodationWebMapper()

    @Bean fun accommodationRepository(
        rows: SpringDataAccommodationRepository,
        mapper: AccommodationPersistenceMapper,
        em: EntityManager,
    ): AccommodationRepository = JpaAccommodationRepository(rows, mapper, em)

    @Bean fun floorPersistenceMapper() = FloorPersistenceMapper()

    @Bean fun floorWebMapper() = FloorWebMapper()

    @Bean fun floorRepository(
        rows: SpringDataFloorRepository,
        mapper: FloorPersistenceMapper,
        em: EntityManager,
    ): FloorRepository = JpaFloorRepository(rows, mapper, em)

    @Bean fun roomTypePersistenceMapper() = RoomTypePersistenceMapper()

    @Bean fun roomTypeWebMapper() = RoomTypeWebMapper()

    @Bean fun roomTypeRepository(
        rows: SpringDataRoomTypeRepository,
        mapper: RoomTypePersistenceMapper,
        em: EntityManager,
    ): RoomTypeRepository = JpaRoomTypeRepository(rows, mapper, em)

    @Bean fun roomStatusPersistenceMapper() = RoomStatusPersistenceMapper()

    @Bean fun roomStatusWebMapper() = RoomStatusWebMapper()

    @Bean fun roomStatusRepository(
        rows: SpringDataRoomStatusRepository,
        mapper: RoomStatusPersistenceMapper,
        em: EntityManager,
    ): RoomStatusRepository = JpaRoomStatusRepository(rows, mapper, em)

    @Bean fun roomPersistenceMapper() = RoomPersistenceMapper()

    @Bean fun roomWebMapper() = RoomWebMapper()

    @Bean fun roomRepository(
        rows: SpringDataRoomRepository,
        mapper: RoomPersistenceMapper,
        em: EntityManager,
    ): RoomRepository = JpaRoomRepository(rows, mapper, em)
}
