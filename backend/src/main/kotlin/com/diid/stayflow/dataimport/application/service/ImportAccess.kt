package com.diid.stayflow.dataimport.application.service

import com.diid.stayflow.dataimport.application.port.outbound.ImportAccommodations
import com.diid.stayflow.dataimport.application.port.outbound.ImportActor
import com.diid.stayflow.dataimport.application.port.outbound.ImportAuthorization
import com.diid.stayflow.dataimport.application.port.outbound.ImportIdentity
import com.diid.stayflow.dataimport.domain.exception.DataImportFailure
import com.diid.stayflow.dataimport.domain.exception.DataImportFailureKind
import com.diid.stayflow.dataimport.domain.exception.conflict
import com.diid.stayflow.dataimport.domain.model.ImportSheet

/**
 * An import writes nothing the owning contexts would not write for a person using their screens, so each sheet needs
 * the permissions those screens need, and the actor imports exactly the sheets whose permissions all hold, at the
 * hotel's current plan. Authorization is checked before the accommodation is read, so a foreign scope never learns
 * how it is configured.
 */
class ImportAccess(
    private val identity: ImportIdentity,
    private val authorization: ImportAuthorization,
    private val accommodations: ImportAccommodations,
) {
    /**
     * The sheets the current actor may import, in import order. An actor who may import none is refused the way a
     * denied action is, with the plan requirement kept when that is what stands in the way.
     */
    fun allowedSheets(accommodationId: String): List<ImportSheet> {
        val actor = identity.current()
        val refusals = ImportPermission.all.associateWith { refusal(actor, accommodationId, it) }
        val allowed = ImportSheet.entries.filter { sheet -> ImportPermission.of(sheet).all { refusals.getValue(it) == null } }
        if (allowed.isEmpty()) throw refusals.values.filterNotNull().first()
        if (!accommodations.isNative(accommodationId)) {
            conflict("Bulk import runs only when StayFlow is the accommodation's PMS", "DATA_IMPORT_PMS_MODE_EXTERNAL")
        }
        return allowed
    }

    /** Why [permission] is missing, or null when it is held. Any other failure (no actor, no such hotel) stops the import. */
    private fun refusal(
        actor: ImportActor,
        accommodationId: String,
        permission: String,
    ): DataImportFailure? =
        try {
            authorization.require(actor, accommodationId, permission)
            null
        } catch (failure: DataImportFailure) {
            if (failure.kind != DataImportFailureKind.FORBIDDEN) throw failure
            failure
        }
}

/** The permissions a sheet needs: reading and writing its catalog, and what its rows refer to. */
object ImportPermission {
    /**
     * Floors, room types and rooms are read together (rooms refer to both others, and Property lists the catalog as
     * one), so any of the three needs all of these.
     */
    private val propertyCatalog =
        listOf("property.floor.read", "property.room_type.read", "property.room.read", "property.room_status.read")

    fun of(sheet: ImportSheet): List<String> =
        when (sheet) {
            ImportSheet.FLOORS -> {
                propertyCatalog + listOf("property.floor.create", "property.floor.update")
            }

            ImportSheet.ROOM_TYPES -> {
                propertyCatalog +
                    listOf("property.room_type.create", "property.room_type.update", "pricing.rate.read", "pricing.rate.update")
            }

            ImportSheet.ROOMS -> {
                propertyCatalog + listOf("property.room.create", "property.room.update")
            }

            ImportSheet.ITEMS -> {
                listOf("inventory.item.read", "inventory.item.manage")
            }

            ImportSheet.SUPPLIERS -> {
                listOf("inventory.supplier.read", "inventory.supplier.manage")
            }
        }

    /** Every permission any sheet asks, once. */
    val all: List<String> = ImportSheet.entries.flatMap(::of).distinct()
}
