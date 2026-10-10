package com.diid.stayflow.inventory.domain.port.outbound

import com.diid.stayflow.inventory.domain.model.ServiceSaleEntry

interface ServiceSaleJournal {
    /** Append in the same transaction as the successful order revision. */
    fun append(entries: List<ServiceSaleEntry>)
}
