package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.port.inbound.ListAccommodationsUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyCapability
import com.diid.stayflow.property.application.port.outbound.PropertyCustomerAccounts
import com.diid.stayflow.property.application.port.outbound.PropertyUnitOfWork
import com.diid.stayflow.property.application.query.ListAccommodationsQuery
import com.diid.stayflow.property.application.result.AccommodationResult
import com.diid.stayflow.property.application.result.PropertyPage
import com.diid.stayflow.property.application.service.mapper.toResult
import com.diid.stayflow.property.domain.exception.forbidden
import com.diid.stayflow.property.domain.model.Accommodation
import com.diid.stayflow.property.domain.model.PropertyActorKind
import com.diid.stayflow.property.domain.port.outbound.AccommodationRepository
import java.time.Clock
import java.util.UUID

/**
 * Client-management lists (an Agency's own clients, the Admin's all clients) name each Owner and how to reach them;
 * an Owner's or Staff's list keeps the id only.
 */
class ListAccommodationsService(
    private val work: PropertyUnitOfWork,
    private val access: PropertyAccess,
    private val repository: AccommodationRepository,
    private val customers: PropertyCustomerAccounts,
) : ListAccommodationsUseCase {
    override fun execute(input: ListAccommodationsQuery): PropertyPage<AccommodationResult> =
        work.execute {
            val actor = input.actor
            val p = input.pagination
            when (actor.kind) {
                PropertyActorKind.AGENCY -> {
                    access.listAgency(actor)
                    page(
                        repository.listByAgencyScope(
                            requireNotNull(actor.agencyOrganizationId),
                            actor.agencyAccommodationIds,
                            p.offset,
                            p.size + 1,
                        ),
                        p.page,
                        p.size,
                        withOwners = true,
                    )
                }

                PropertyActorKind.ADMIN -> {
                    access.listAdmin(actor)
                    page(repository.list(null, null, p.offset, p.size + 1), p.page, p.size, withOwners = true)
                }

                PropertyActorKind.OWNER -> {
                    access.listOwned(actor)
                    page(repository.list(actor.id, null, p.offset, p.size + 1), p.page, p.size, withOwners = false)
                }

                PropertyActorKind.STAFF -> {
                    val id = actor.accommodationId ?: forbidden()
                    access.require(actor, id, PropertyCapability.ACCOMMODATION_READ)
                    page(repository.list(null, id, p.offset, p.size + 1), p.page, p.size, withOwners = false)
                }

                else -> {
                    forbidden()
                }
            }
        }

    /** [rows] holds one row past the page, which only tells whether another page follows. */
    private fun page(
        rows: List<Accommodation>,
        page: Int,
        size: Int,
        withOwners: Boolean,
    ): PropertyPage<AccommodationResult> {
        val shown = rows.take(size)
        val owners = if (withOwners) customers.contacts(shown.map { it.ownerId }.toSet()) else emptyMap()
        return PropertyPage(shown.map { it.toResult().copy(owner = owners[it.ownerId]) }, page, size, rows.size > size)
    }
}
