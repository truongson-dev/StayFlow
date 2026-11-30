package com.diid.stayflow.finance.adapter.outbound.crosscontext

import com.diid.stayflow.authorization.application.port.inbound.ListPermissionHoldersUseCase
import com.diid.stayflow.finance.application.port.outbound.DebtReminderAudience
import com.diid.stayflow.finance.application.port.outbound.DebtReminderAudiences
import com.diid.stayflow.finance.domain.model.FinancePermission
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.staff.application.port.inbound.ReadStaffIdentityContextUseCase
import com.diid.stayflow.staff.application.query.ReadStaffIdentityContextQuery
import java.time.ZoneId

/**
 * The Owner and every active staff member holding [FinancePermission.DEBT_SETTLE]; shifts are deliberately not read, so
 * whoever settles debts hears about a payable on or off duty.
 */
class PropertyDebtReminderAudienceAdapter(
    private val properties: ReadAccommodationContextUseCase,
    private val holders: ListPermissionHoldersUseCase,
    private val staff: ReadStaffIdentityContextUseCase,
) : DebtReminderAudiences {
    override fun of(accommodationId: String): DebtReminderAudience? =
        financeContext {
            properties.execute(accommodationId)?.takeIf { it.deletedAt == null }?.let { property ->
                DebtReminderAudience(
                    ZoneId.of(property.timeZone),
                    property.ownerId,
                    holders
                        .execute(accommodationId, FinancePermission.DEBT_SETTLE)
                        .filter { staff.execute(ReadStaffIdentityContextQuery(accommodationId, it))?.active == true }
                        .toSet(),
                )
            }
        }
}
