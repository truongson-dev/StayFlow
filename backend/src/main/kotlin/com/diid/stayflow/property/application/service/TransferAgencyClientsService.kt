package com.diid.stayflow.property.application.service
import com.diid.stayflow.property.application.command.TransferAgencyClientsCommand
import com.diid.stayflow.property.application.port.inbound.CountAgencyClientsUseCase
import com.diid.stayflow.property.application.port.inbound.TransferAgencyClientsUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyAgencyContacts
import com.diid.stayflow.property.application.port.outbound.PropertyCustomerAccounts
import com.diid.stayflow.property.application.port.outbound.PropertyMail
import com.diid.stayflow.property.application.port.outbound.PropertyMailContact
import com.diid.stayflow.property.application.port.outbound.PropertyUnitOfWork
import com.diid.stayflow.property.application.result.PropertyContextException
import com.diid.stayflow.property.domain.exception.PropertyFailure
import com.diid.stayflow.property.domain.exception.conflict
import com.diid.stayflow.property.domain.exception.invalid
import com.diid.stayflow.property.domain.exception.missing
import com.diid.stayflow.property.domain.model.OwnerAgencyAssignment
import com.diid.stayflow.property.domain.port.outbound.AccommodationRepository
import java.time.Clock

class CountAgencyClientsService(
    private val work: PropertyUnitOfWork,
    private val repository: AccommodationRepository,
) : CountAgencyClientsUseCase {
    override fun execute(agencyId: String) = work.execute { repository.listOwnedIds(null, agencyId).size.toLong() }
}

class TransferAgencyClientsService(
    private val work: PropertyUnitOfWork,
    private val repository: AccommodationRepository,
    private val customers: PropertyCustomerAccounts,
    private val agencies: PropertyAgencyContacts,
    private val mail: PropertyMail,
    private val clock: Clock,
) : TransferAgencyClientsUseCase {
    override fun execute(command: TransferAgencyClientsCommand): Long =
        try {
            work.execute {
                if (command.sourceId.isBlank() || command.targetId.isBlank() ||
                    command.sourceId == command.targetId
                ) {
                    invalid("A different receiving Agency is required", "PROPERTY_SAME_AGENCY")
                }
                val owners =
                    repository
                        .listByAgency(command.sourceId, 0, Int.MAX_VALUE)
                        .map { it.ownerId }
                        .distinct()
                        .sorted()
                owners.forEach(repository::lockOwnerAgencyAssignment)
                var transferred = 0L
                val movedByOwner = sortedMapOf<String, MutableList<String>>()
                while (true) {
                    val batch = repository.listByAgency(command.sourceId, 0, 100)
                    if (batch.isEmpty()) break
                    for (item in batch.sortedBy { it.id }) {
                        val current = repository.find(item.id, true) ?: missing()
                        if (current.agencyId != command.sourceId) conflict("Client ownership changed", "PROPERTY_CLIENT_OWNERSHIP_CHANGED")
                        repository.save(current.assignAgency(command.targetId, clock.instant()))
                        transferred++
                        movedByOwner.getOrPut(current.ownerId) { mutableListOf() } += current.name
                    }
                }
                owners.forEach { ownerId ->
                    OwnerAgencyAssignment.requireOrganization(repository.list(ownerId, null, 0, Int.MAX_VALUE), command.targetId)
                }
                announce(movedByOwner, command.targetId)
                transferred
            }
        } catch (failure: PropertyFailure) {
            throw PropertyContextException(failure.code, failure.kind.name, failure.message ?: failure.code)
        }

    /** Tells each Owner whose hotels moved, and the receiving Agency once. A bulk transfer is Admin's act, so no actor is skipped. */
    private fun announce(
        movedByOwner: Map<String, List<String>>,
        targetId: String,
    ) {
        if (movedByOwner.isEmpty()) return
        val receiving = agencies.of(targetId) ?: return
        val owners = customers.contacts(movedByOwner.keys)
        movedByOwner.forEach { (ownerId, hotels) ->
            owners[ownerId]?.let { mail.hotelsMovedForOwner(PropertyMailContact(it.name, it.email), hotels, receiving) }
        }
        mail.hotelsReceived(receiving, movedByOwner.values.flatten().sorted())
    }
}
