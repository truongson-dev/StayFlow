package com.diid.stayflow.authorization.adapter.outbound.persistence

import com.diid.stayflow.authorization.adapter.outbound.persistence.mapper.AuthorizationPersistenceMapper
import com.diid.stayflow.authorization.domain.model.AccessChange
import com.diid.stayflow.authorization.domain.port.outbound.AccessChangeRepository
import org.springframework.data.domain.PageRequest
import java.time.Instant

class JpaAccessChangeRepository(
    private val rows: SpringDataAccessChangeRepository,
    private val mapper: AuthorizationPersistenceMapper,
) : AccessChangeRepository {
    override fun append(change: AccessChange) {
        rows.saveAndFlush(mapper.change(change))
    }

    override fun findPage(
        accommodationId: String,
        staffId: String?,
        before: Instant?,
        beforeId: String?,
        limit: Int,
    ): List<AccessChange> {
        val page = PageRequest.of(0, limit)
        val results =
            when {
                before == null && staffId == null -> rows.firstPage(accommodationId, page)
                before == null -> rows.firstPageForStaff(accommodationId, requireNotNull(staffId), page)
                staffId == null -> rows.beforePage(accommodationId, before, requireNotNull(beforeId), page)
                else -> rows.beforePageForStaff(accommodationId, staffId, before, requireNotNull(beforeId), page)
            }
        return results.map(mapper::change)
    }
}
