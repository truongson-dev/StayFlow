package com.diid.stayflow.booking.adapter.outbound.persistence.entity

import com.diid.stayflow.booking.domain.model.StayKind
import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.EnumType
import jakarta.persistence.Enumerated
import jakarta.persistence.Id
import jakarta.persistence.Table
import org.hibernate.annotations.SQLRestriction
import java.time.Instant

@Entity
@SQLRestriction("code IS NOT NULL")
@Table(name = "reservations")
class ReservationJpaEntity(
    @Id @Column(name = "id", nullable = false) var id: String = "",
    @Column(name = "room_id") var roomId: String = "",
    @Column(name = "code", length = 8) var code: String = "",
    @Column(name = "accommodation_id", nullable = false) var accommodationId: String = "",
    @Column(name = "expires_at", nullable = false) var expiresAt: Instant = Instant.EPOCH,
    @Column(name = "starts_at") var startsAt: Instant? = null,
    @Column(name = "occupancy_applied_at") var occupancyAppliedAt: Instant? = null,
    @Column(name = "checkout_finalized_at") var checkoutFinalizedAt: Instant? = null,
    // Written once, on insert, from the application clock like updated_at (never the database's own clock).
    @Column(name = "created_at", nullable = false, updatable = false) var createdAt: Instant = Instant.EPOCH,
    @Column(name = "updated_at", nullable = false) var updatedAt: Instant = Instant.EPOCH,
    /** Fixed at creation (`reservations_stay_kind_fixed`): written by the insert only. */
    @Enumerated(EnumType.STRING)
    @Column(name = "stay_kind", nullable = false, updatable = false)
    var kind: StayKind = StayKind.GUEST_QR,
)
