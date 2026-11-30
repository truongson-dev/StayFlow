package com.diid.stayflow.communication.adapter.outbound.persistence.entity

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.Table
import java.time.Instant

@Entity
@Table(name = "communication_channels")
class CommunicationChannelJpaEntity(
    @Id var id: String = "",
    @Column(name = "accommodation_id") var accommodationId: String = "",
    @Column(name = "request_id") var taskId: String? = null,
    var name: String = "",
    var description: String? = null,
    @Column(name = "sort_order") var sortOrder: Int = 0,
    @Column(name = "is_active") var active: Boolean = true,
    @Column(name = "is_voice_open") var voiceOpen: Boolean = false,
    @Column(name = "created_by_staff_id") var createdByStaffId: String? = null,
    @Column(name = "created_at") var createdAt: Instant = Instant.EPOCH,
    @Column(name = "updated_at") var updatedAt: Instant = Instant.EPOCH,
    @Column(name = "checkout_reservation_id") var checkoutReservationId: String? = null,
)
