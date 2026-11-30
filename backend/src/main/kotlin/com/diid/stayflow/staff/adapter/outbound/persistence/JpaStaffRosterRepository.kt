package com.diid.stayflow.staff.adapter.outbound.persistence

import com.diid.stayflow.staff.domain.model.StaffRosterMember
import com.diid.stayflow.staff.domain.port.outbound.StaffRosterRepository
import jakarta.persistence.EntityManager
import jakarta.persistence.Tuple
import java.time.Instant

class JpaStaffRosterRepository(
    private val em: EntityManager,
) : StaffRosterRepository {
    override fun find(
        accommodationId: String,
        now: Instant,
    ): List<StaffRosterMember> =
        em
            .createQuery(
                """
                select s.id as id, s.name as name,
                    case when w.id is not null then true else false end as onDuty,
                    w.startedAt as shiftStartedAt, w.expectedEndAt as shiftEndsAt
                from StaffProfileJpaEntity s left join WorkShiftJpaEntity w
                    on w.accommodationId=s.accommodationId and w.staffId=s.id
                    and w.endedAt is null and w.startedAt<=:now and w.expectedEndAt>:now
                where s.accommodationId=:scope and s.active=true
                """.trimIndent(),
                Tuple::class.java,
            ).setParameter("scope", accommodationId)
            .setParameter("now", now)
            .resultList
            .map {
                StaffRosterMember(
                    it.get("id", String::class.java),
                    it.get("name", String::class.java),
                    it.get("onDuty", Boolean::class.javaObjectType),
                    it.get("shiftStartedAt", Instant::class.java),
                    it.get("shiftEndsAt", Instant::class.java),
                )
            }
}
