package com.diid.stayflow.finance.adapter.outbound.crosscontext

import com.diid.stayflow.authorization.application.port.inbound.ListPermissionHoldersUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceCloserDirectory
import com.diid.stayflow.finance.domain.model.FinancePermission
import com.diid.stayflow.finance.domain.model.OnDutyCloser
import com.diid.stayflow.staff.application.port.inbound.ReadOnDutyStaffContextUseCase
import java.time.Instant

/** Staff owns who is on duty; authorization owns who effectively holds the close permission. */
class StaffFinanceAdapter(
    private val onDuty: ReadOnDutyStaffContextUseCase,
    private val holders: ListPermissionHoldersUseCase,
) : FinanceCloserDirectory {
    override fun onDuty(
        accommodationId: String,
        now: Instant,
    ): List<OnDutyCloser> =
        financeContext {
            val closers = holders.execute(accommodationId, FinancePermission.SHIFT_CLOSE)
            onDuty.execute(accommodationId, now).filter { it.id in closers }.map { OnDutyCloser(it.id, it.expectedEndAt) }
        }
}
