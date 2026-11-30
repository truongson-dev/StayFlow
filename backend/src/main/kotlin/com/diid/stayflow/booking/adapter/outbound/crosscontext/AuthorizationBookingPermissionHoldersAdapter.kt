package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.authorization.application.port.inbound.ListPermissionHoldersUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingPermissionHolders

class AuthorizationBookingPermissionHoldersAdapter(
    private val holders: ListPermissionHoldersUseCase,
) : BookingPermissionHolders {
    override fun ids(
        accommodationId: String,
        permissionCode: String,
    ): Set<String> = bookingContext { holders.execute(accommodationId, permissionCode) }
}
