package com.diid.stayflow.inventory.adapter.outbound.crosscontext

import com.diid.stayflow.inventory.application.port.outbound.InventoryStaffNames
import com.diid.stayflow.staff.application.port.inbound.ReadStaffIdentityContextUseCase
import com.diid.stayflow.staff.application.query.ReadStaffIdentityContextQuery

class StaffInventoryNamesAdapter(
    private val identities: ReadStaffIdentityContextUseCase,
) : InventoryStaffNames {
    override fun name(
        accommodationId: String,
        staffId: String,
    ): String? = inventoryContext { identities.execute(ReadStaffIdentityContextQuery(accommodationId, staffId = staffId))?.name }
}
