package com.diid.stayflow.staff.adapter.outbound.crosscontext

import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.staff.application.port.outbound.StaffAccommodation
import com.diid.stayflow.staff.application.port.outbound.StaffAccommodationContext

class PropertyStaffAccommodationAdapter(
    private val read: ReadAccommodationContextUseCase,
) : StaffAccommodation {
    override fun read(scope: String): StaffAccommodationContext? =
        read.execute(scope)?.let {
            StaffAccommodationContext(
                it.id,
                it.ownerId,
                it.name,
                it.status == "active" && it.deletedAt == null,
            )
        }
}
