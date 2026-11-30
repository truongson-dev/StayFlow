package com.diid.stayflow.staff.adapter.outbound.persistence

import com.diid.stayflow.staff.adapter.outbound.persistence.entity.StaffProfileJpaEntity
import com.diid.stayflow.staff.adapter.outbound.persistence.mapper.StaffProfilePersistenceMapper
import com.diid.stayflow.staff.domain.model.OnDutyStaff
import com.diid.stayflow.staff.domain.port.outbound.OnDutyStaffRepository
import jakarta.persistence.EntityManager
import java.time.Instant

class JpaOnDutyStaffRepository(
    private val em: EntityManager,
    private val mapper: StaffProfilePersistenceMapper,
) : OnDutyStaffRepository {
    // A staff member has at most one open shift (staff_work_shifts_u2), so the join yields one row per person.
    override fun find(
        accommodationId: String,
        now: Instant,
    ) = em
        .createQuery(
            "select s, w.expectedEndAt from StaffProfileJpaEntity s, WorkShiftJpaEntity w where s.accommodationId = :scope " +
                "and s.active = true and w.accommodationId = s.accommodationId and w.staffId = s.id and w.endedAt is null " +
                "and w.startedAt <= :now and w.expectedEndAt > :now order by s.name, s.id",
            Array<Any>::class.java,
        ).setParameter("scope", accommodationId)
        .setParameter("now", now)
        .resultList
        .map { OnDutyStaff(mapper.toDomain(it[0] as StaffProfileJpaEntity), it[1] as Instant) }
}
