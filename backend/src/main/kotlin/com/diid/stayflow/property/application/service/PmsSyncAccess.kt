package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.command.PmsSyncScope
import com.diid.stayflow.property.application.port.outbound.PropertyCapability
import com.diid.stayflow.property.application.port.outbound.PropertyPmsRecipes
import com.diid.stayflow.property.domain.exception.conflict
import com.diid.stayflow.property.domain.model.Accommodation

class PmsSyncAccess(
    private val access: PropertyAccess,
    private val recipes: PropertyPmsRecipes,
) {
    /**
     * A catalog import (hotel, room types, rooms) onboards the PMS until a holder of the onboarding permission confirmed
     * the hotel's reading recipe; from then on the imports come from reading by that recipe, which the PMS sync
     * permission runs.
     */
    fun requireCatalog(scope: PmsSyncScope): Accommodation =
        require(
            scope,
            if (recipes.confirmed(scope.accommodationId)) PropertyCapability.PMS_SYNC_REALTIME else PropertyCapability.PMS_SYNC_ONBOARD,
        )

    fun require(
        scope: PmsSyncScope,
        capability: PropertyCapability,
    ): Accommodation {
        val hotel = access.require(scope.actor, scope.accommodationId, capability, true)
        // StayFlow is the PMS in native mode; a browser snapshot must never overwrite its catalog or room states.
        if (hotel.native) conflict("Accommodation runs StayFlow as its PMS", "PROPERTY_PMS_MODE_NATIVE")
        if (hotel.status != "active") conflict("PMS sync requires an active accommodation", "PROPERTY_ACCOMMODATION_INACTIVE")
        return hotel
    }
}
