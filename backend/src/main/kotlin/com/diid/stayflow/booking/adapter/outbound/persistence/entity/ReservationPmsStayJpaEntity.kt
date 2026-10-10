package com.diid.stayflow.booking.adapter.outbound.persistence.entity

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.Table
import java.time.Instant

@Entity
@Table(name = "reservation_pms_stays")
class ReservationPmsStayJpaEntity(
    @Id @Column(name = "id", nullable = false) var id: String = "",
    @Column(name = "accommodation_id", nullable = false) var accommodationId: String = "",
    @Column(name = "pms_account_id", nullable = false) var pmsAccountId: String = "",
    @Column(name = "pms_booking_id", nullable = false) var pmsBookingId: String = "",
    @Column(name = "pms_room_stay_id", nullable = false) var pmsRoomStayId: String = "",
    @Column(name = "room_id", nullable = false) var roomId: String = "",
    @Column(name = "reservation_id") var reservationId: String? = null,
    @Column(name = "cleaning_task_id") var cleaningTaskId: String? = null,
    @Column(name = "created_at", nullable = false) var createdAt: Instant = Instant.EPOCH,
    @Column(name = "updated_at", nullable = false) var updatedAt: Instant = Instant.EPOCH,
)
