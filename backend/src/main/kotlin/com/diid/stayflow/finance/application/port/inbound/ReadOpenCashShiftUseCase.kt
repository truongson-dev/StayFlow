package com.diid.stayflow.finance.application.port.inbound

import com.diid.stayflow.finance.application.result.OpenCashShiftResult

/** System read for property's PMS mode switch (decision T11b): the accommodation's open cash shift, if any. No actor check. */
fun interface ReadOpenCashShiftUseCase {
    fun execute(accommodationId: String): OpenCashShiftResult?
}
