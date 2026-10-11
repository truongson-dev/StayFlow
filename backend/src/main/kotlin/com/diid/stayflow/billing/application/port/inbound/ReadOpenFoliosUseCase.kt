package com.diid.stayflow.billing.application.port.inbound

import com.diid.stayflow.billing.application.result.OpenFolioResult

/** System read for property's PMS mode switch (decision T11b): money still open on the accommodation's folios. */
fun interface ReadOpenFoliosUseCase {
    fun execute(accommodationId: String): List<OpenFolioResult>
}
