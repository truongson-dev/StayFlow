package com.diid.stayflow.configuration.application.service

import com.diid.stayflow.configuration.application.port.inbound.ReadPmsPoliciesUseCase
import com.diid.stayflow.configuration.application.port.outbound.ConfigurationUnitOfWork
import com.diid.stayflow.configuration.application.result.BookingDepositPolicy
import com.diid.stayflow.configuration.application.result.BookingHoldPolicy
import com.diid.stayflow.configuration.application.result.CashShiftModePolicy
import com.diid.stayflow.configuration.application.result.EinvoiceConfigPolicy
import com.diid.stayflow.configuration.application.result.IdentityRetentionPolicy
import com.diid.stayflow.configuration.application.result.PmsPoliciesResult
import com.diid.stayflow.configuration.application.result.PmsPoliciesUnavailable
import com.diid.stayflow.configuration.application.result.StayCheckInOutPolicy
import com.diid.stayflow.configuration.application.result.StayOvernightPolicy
import com.diid.stayflow.configuration.application.result.StaySurchargePolicy
import com.diid.stayflow.configuration.application.result.VatPolicy
import com.diid.stayflow.configuration.domain.model.BookingDepositValue
import com.diid.stayflow.configuration.domain.model.BookingHoldValue
import com.diid.stayflow.configuration.domain.model.BusinessPolicyKey
import com.diid.stayflow.configuration.domain.model.CashShiftModeValue
import com.diid.stayflow.configuration.domain.model.EinvoiceConfigValue
import com.diid.stayflow.configuration.domain.model.IdentityRetentionValue
import com.diid.stayflow.configuration.domain.model.StayCheckInOutValue
import com.diid.stayflow.configuration.domain.model.StayOvernightValue
import com.diid.stayflow.configuration.domain.model.StaySurchargeValue
import com.diid.stayflow.configuration.domain.model.VatValue
import com.diid.stayflow.configuration.domain.port.outbound.ConfigurationRepository
import com.diid.stayflow.configuration.domain.port.outbound.ConfigurationSnapshot

class ReadPmsPoliciesService(
    private val work: ConfigurationUnitOfWork,
    private val repository: ConfigurationRepository,
) : ReadPmsPoliciesUseCase {
    override fun execute(accommodationId: String): PmsPoliciesResult =
        try {
            work.execute { result(repository.snapshot(accommodationId)) }
        } catch (failure: RuntimeException) {
            throw PmsPoliciesUnavailable(failure)
        }

    private fun result(snapshot: ConfigurationSnapshot): PmsPoliciesResult {
        val stay = snapshot.effective(BusinessPolicyKey.STAY_CHECK_IN_OUT) as StayCheckInOutValue
        val overnight = snapshot.effective(BusinessPolicyKey.STAY_OVERNIGHT) as StayOvernightValue
        val surcharge = snapshot.effective(BusinessPolicyKey.STAY_SURCHARGE) as StaySurchargeValue
        val hold = snapshot.effective(BusinessPolicyKey.BOOKING_HOLD) as BookingHoldValue
        val deposit = snapshot.effective(BusinessPolicyKey.BOOKING_DEPOSIT) as BookingDepositValue
        val vat = snapshot.effective(BusinessPolicyKey.TAX_VAT) as VatValue
        val cash = snapshot.effective(BusinessPolicyKey.FINANCE_CASH_SHIFT_MODE) as CashShiftModeValue
        val einvoice = snapshot.effective(BusinessPolicyKey.EINVOICE_CONFIG) as EinvoiceConfigValue
        val retention = snapshot.effective(BusinessPolicyKey.GUEST_IDENTITY_RETENTION) as IdentityRetentionValue
        return PmsPoliciesResult(
            StayCheckInOutPolicy(stay.checkIn, stay.checkOut),
            StayOvernightPolicy(overnight.start, overnight.end),
            StaySurchargePolicy(
                surcharge.earlyCheckInPerHour,
                surcharge.lateCheckOutPerHour,
                surcharge.graceMinutes,
                surcharge.roundingBlockMinutes,
                surcharge.halfDayAfterHours,
                surcharge.fullDayAfterHours,
                surcharge.extensionRequiredAfterHours,
                surcharge.halfDayPercent,
                surcharge.fullDayPercent,
                surcharge.autoApplyToFolio,
            ),
            BookingHoldPolicy(hold.holdMinutes),
            BookingDepositPolicy(deposit.enabled, deposit.percent),
            VatPolicy(vat.enabled, vat.percent),
            CashShiftModePolicy(cash.mode.name, cash.businessDayClosesAt),
            EinvoiceConfigPolicy(
                einvoice.issueMode.name,
                einvoice.provider?.name,
                einvoice.providerMode.name,
                einvoice.sellerName,
                einvoice.sellerTaxCode,
                einvoice.sellerAddress,
                einvoice.sellerPhone,
                einvoice.sellerEmail,
                einvoice.sellerBankAccount,
                einvoice.sellerBankName,
                einvoice.serial,
                einvoice.template,
            ),
            IdentityRetentionPolicy(retention.purgeAfterCheckoutHours, retention.unusedDeclarationDays),
        )
    }
}
