package com.diid.stayflow.property.domain.port.outbound
import com.diid.stayflow.property.domain.model.CatalogResource

/** Shared signature only. Consumers inject a concrete aggregate's repository. */
interface CatalogRepository<T : CatalogResource> {
    fun find(
        scope: String,
        id: String,
        lock: Boolean = false,
    ): T?

    fun list(
        scope: String,
        active: Boolean?,
        offset: Int,
        limit: Int,
    ): List<T>

    fun save(resource: T): T
}
