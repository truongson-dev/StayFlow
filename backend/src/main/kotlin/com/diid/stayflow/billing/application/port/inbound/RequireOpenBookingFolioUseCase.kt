package com.diid.stayflow.billing.application.port.inbound

import com.diid.stayflow.billing.application.query.FolioQuery

/** Inventory creation holds the actual financial root through insert; joins the caller's transaction. */
fun interface RequireOpenBookingFolioUseCase {
    fun execute(query: FolioQuery)
}
