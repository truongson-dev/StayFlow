package com.diid.stayflow.staff.adapter.outbound.persistence

import com.diid.stayflow.staff.domain.model.StaffShiftSpan
import com.diid.stayflow.staff.domain.port.outbound.StaffShiftSpanRepository
import jakarta.persistence.EntityManager
import jakarta.persistence.Tuple
import java.time.Instant

class JpaStaffShiftSpanRepository(
    private val em: EntityManager,
) : StaffShiftSpanRepository {
    override fun find(
        accommodationId: String,
        from: Instant,
        until: Instant,
    ): List<StaffShiftSpan> =
        em
            .createQuery(
                """
                select w.staffId as staffId, w.startedAt as startedAt,
                    coalesce(w.endedAt, w.expectedEndAt) as endsAt
                from WorkShiftJpaEntity w
                where w.accommodationId=:scope and w.startedAt<:until and coalesce(w.endedAt, w.expectedEndAt)>:from
                order by w.startedAt
                """.trimIndent(),
                Tuple::class.java,
            ).setParameter("scope", accommodationId)
            .setParameter("from", from)
            .setParameter("until", until)
            .resultList
            .map {
                StaffShiftSpan(
                    it.get("staffId", String::class.java),
                    it.get("startedAt", Instant::class.java),
                    it.get("endsAt", Instant::class.java),
                )
            }
}
