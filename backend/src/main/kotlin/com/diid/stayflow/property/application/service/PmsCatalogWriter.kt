package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.command.PmsSyncScope
import com.diid.stayflow.property.application.port.outbound.PropertyStaffActivity
import com.diid.stayflow.property.domain.model.CatalogResource
import com.diid.stayflow.property.domain.port.outbound.CatalogRepository

/** Used within the sync transaction after authorization and a real catalog diff. */
class PmsCatalogWriter(
    private val integrity: CatalogIntegrity,
    private val activity: PropertyStaffActivity,
) {
    fun <T : CatalogResource> save(
        scope: PmsSyncScope,
        repository: CatalogRepository<T>,
        resource: T,
        creating: Boolean = false,
    ): T {
        integrity.validateReferences(resource)
        val before = if (creating) null else repository.find(scope.accommodationId, resource.id)
        return repository.save(resource).also {
            val operation = if (creating) "create" else "update"
            activity.append(
                scope.actor,
                scope.accommodationId,
                "property.${resource.kind.name.lowercase()}.$operation",
                resource.kind.name,
                resource.id,
                resource.updatedAt,
                catalogAuditDetails(before, resource) + mapOf("source" to "PMS"),
            )
        }
    }
}
