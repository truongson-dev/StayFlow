package com.diid.stayflow.configuration.domain.model

import com.diid.stayflow.configuration.domain.exception.invalid
import java.time.LocalTime
import java.time.format.DateTimeFormatter

/** Business policy catalog in display order; `task.sla` stays first as the collection's primary entry. */
enum class BusinessPolicyKey(
    val key: String,
) {
    TASK_SLA("task.sla"),
    TASK_PROCESSING_SLA("task.processing_sla"),
    TASK_MANAGER_ALERTS("task.manager_alerts"),
    TASK_HOUSEKEEPING("task.housekeeping"),
    STAY_CHECK_IN_OUT("stay.check_in_out"),
    STAY_OVERNIGHT("stay.overnight"),
    STAY_SURCHARGE("stay.surcharge"),
    BOOKING_HOLD("booking.hold"),
    BOOKING_DEPOSIT("booking.deposit"),
    TAX_VAT("tax.vat"),
    FINANCE_CASH_SHIFT_MODE("finance.cash_shift_mode"),
    EINVOICE_CONFIG("einvoice.config"),
    GUEST_IDENTITY_RETENTION("guest.identity_retention"),
    PROCESS_MONITORING("process.monitoring"),
    ;

    val defaultValue: BusinessPolicyValue
        get() =
            when (this) {
                TASK_SLA -> TaskSlaValue.DEFAULT
                TASK_PROCESSING_SLA -> TaskProcessingSlaValue.DEFAULT
                TASK_MANAGER_ALERTS -> TaskManagerAlertsValue.DEFAULT
                TASK_HOUSEKEEPING -> HousekeepingValue.DEFAULT
                STAY_CHECK_IN_OUT -> StayCheckInOutValue.DEFAULT
                STAY_OVERNIGHT -> StayOvernightValue.DEFAULT
                STAY_SURCHARGE -> StaySurchargeValue.DEFAULT
                BOOKING_HOLD -> BookingHoldValue.DEFAULT
                BOOKING_DEPOSIT -> BookingDepositValue.DEFAULT
                TAX_VAT -> VatValue.DEFAULT
                FINANCE_CASH_SHIFT_MODE -> CashShiftModeValue.DEFAULT
                EINVOICE_CONFIG -> EinvoiceConfigValue.DEFAULT
                GUEST_IDENTITY_RETENTION -> IdentityRetentionValue.DEFAULT
                PROCESS_MONITORING -> ProcessMonitoringValue.DEFAULT
            }

    /** Builds the typed value from plain decoded fields; unknown, missing or mistyped fields are rejected. */
    fun parse(fields: Map<String, Any?>): BusinessPolicyValue =
        when (this) {
            PROCESS_MONITORING -> {
                ProcessMonitoringValue.parse(fields)
            }

            TASK_SLA -> {
                if (fields.keys != setOf("reminderMinutes", "escalationMinutes")) {
                    invalid("Require exactly reminderMinutes and escalationMinutes", params = mapOf("field" to "value"))
                }
                val input = PolicyFields(fields)
                TaskSlaValue(input.int("reminderMinutes"), input.int("escalationMinutes"))
            }

            TASK_HOUSEKEEPING -> {
                PolicyFields(fields, HousekeepingValue.DEFAULT).run {
                    HousekeepingValue(boolean("scheduled"), int("intervalDays"), time("serviceAt"), boolean("inspectionRequired"))
                }
            }

            TASK_MANAGER_ALERTS -> {
                PolicyFields(fields, TaskManagerAlertsValue.DEFAULT).run { TaskManagerAlertsValue(enum<TaskManagerAlertMode>("mode")) }
            }

            TASK_PROCESSING_SLA -> {
                PolicyFields(fields, TaskProcessingSlaValue.DEFAULT).run {
                    TaskProcessingSlaValue(int("reminderMinutes"), int("escalationMinutes"))
                }
            }

            STAY_CHECK_IN_OUT -> {
                PolicyFields(fields, StayCheckInOutValue.DEFAULT).run { StayCheckInOutValue(time("checkIn"), time("checkOut")) }
            }

            STAY_OVERNIGHT -> {
                PolicyFields(fields, StayOvernightValue.DEFAULT).run { StayOvernightValue(time("start"), time("end")) }
            }

            STAY_SURCHARGE -> {
                PolicyFields(fields, StaySurchargeValue.DEFAULT).run {
                    StaySurchargeValue(
                        money("earlyCheckInPerHour"),
                        money("lateCheckOutPerHour"),
                        int("graceMinutes"),
                        int("roundingBlockMinutes"),
                        int("halfDayAfterHours"),
                        int("fullDayAfterHours"),
                        int("extensionRequiredAfterHours"),
                        int("halfDayPercent"),
                        int("fullDayPercent"),
                        boolean("autoApplyToFolio"),
                    )
                }
            }

            BOOKING_HOLD -> {
                PolicyFields(fields, BookingHoldValue.DEFAULT).run { BookingHoldValue(int("holdMinutes")) }
            }

            BOOKING_DEPOSIT -> {
                PolicyFields(fields, BookingDepositValue.DEFAULT).run { BookingDepositValue(boolean("enabled"), int("percent")) }
            }

            TAX_VAT -> {
                PolicyFields(fields, VatValue.DEFAULT).run { VatValue(boolean("enabled"), int("percent")) }
            }

            FINANCE_CASH_SHIFT_MODE -> {
                PolicyFields(fields, CashShiftModeValue.DEFAULT).run {
                    CashShiftModeValue(enum<CashShiftMode>("mode"), time("businessDayClosesAt"))
                }
            }

            EINVOICE_CONFIG -> {
                PolicyFields(fields, EinvoiceConfigValue.DEFAULT).run {
                    EinvoiceConfigValue(
                        enum<EinvoiceIssueMode>("issueMode"),
                        nullableEnum<EinvoiceProvider>("provider"),
                        enum<EinvoiceProviderMode>("providerMode"),
                        text("sellerName"),
                        text("sellerTaxCode"),
                        text("sellerAddress"),
                        text("sellerPhone"),
                        text("sellerEmail"),
                        text("sellerBankAccount"),
                        text("sellerBankName"),
                        text("serial"),
                        text("template"),
                    )
                }
            }

            GUEST_IDENTITY_RETENTION -> {
                PolicyFields(fields, IdentityRetentionValue.DEFAULT).run {
                    IdentityRetentionValue(int("purgeAfterCheckoutHours"), int("unusedDeclarationDays"))
                }
            }
        }

    companion object {
        fun find(key: String): BusinessPolicyKey? = entries.firstOrNull { it.key == key }
    }
}

/** A typed business policy value; [fields] is its canonical wire/storage shape in stable field order. */
sealed interface BusinessPolicyValue : ConfigurationValue {
    val policyKey: BusinessPolicyKey

    fun fields(): Map<String, Any?>
}

data class StayCheckInOutValue(
    val checkIn: LocalTime,
    val checkOut: LocalTime,
) : BusinessPolicyValue {
    init {
        requireMinute(checkIn, "checkIn")
        requireMinute(checkOut, "checkOut")
    }

    override val policyKey get() = BusinessPolicyKey.STAY_CHECK_IN_OUT

    override fun fields(): Map<String, Any?> = linkedMapOf("checkIn" to checkIn.format(HH_MM), "checkOut" to checkOut.format(HH_MM))

    companion object {
        val DEFAULT = StayCheckInOutValue(LocalTime.of(14, 0), LocalTime.of(12, 0))
    }
}

/**
 * The one night the OVERNIGHT rate plan sells: from [start] on a night to [end] the next day. [end] must be before
 * [start], so the window crosses midnight. Default 22:00 → 12:00, the Vietnamese "giá qua đêm" convention.
 */
data class StayOvernightValue(
    val start: LocalTime,
    val end: LocalTime,
) : BusinessPolicyValue {
    init {
        requireMinute(start, "start")
        requireMinute(end, "end")
        if (!end.isBefore(
                start,
            )
        ) {
            invalid("end must be before start: the overnight window crosses midnight", params = mapOf("field" to "end"))
        }
    }

    override val policyKey get() = BusinessPolicyKey.STAY_OVERNIGHT

    override fun fields(): Map<String, Any?> = linkedMapOf("start" to start.format(HH_MM), "end" to end.format(HH_MM))

    companion object {
        val DEFAULT = StayOvernightValue(LocalTime.of(22, 0), LocalTime.of(12, 0))
    }
}

/**
 * Early check-in / late check-out surcharge. Money is VND per hour; the tiers must satisfy
 * `halfDayAfterHours < fullDayAfterHours <= extensionRequiredAfterHours`.
 */
data class StaySurchargeValue(
    val earlyCheckInPerHour: Long,
    val lateCheckOutPerHour: Long,
    val graceMinutes: Int,
    val roundingBlockMinutes: Int,
    val halfDayAfterHours: Int,
    val fullDayAfterHours: Int,
    val extensionRequiredAfterHours: Int,
    val halfDayPercent: Int,
    val fullDayPercent: Int,
    val autoApplyToFolio: Boolean,
) : BusinessPolicyValue {
    init {
        requireRange(earlyCheckInPerHour, 0, MAX_MONEY, "earlyCheckInPerHour")
        requireRange(lateCheckOutPerHour, 0, MAX_MONEY, "lateCheckOutPerHour")
        requireRange(graceMinutes.toLong(), 0, MAX_MINUTES_IN_DAY, "graceMinutes")
        requireRange(roundingBlockMinutes.toLong(), 1, MAX_MINUTES_IN_DAY, "roundingBlockMinutes")
        requireRange(halfDayAfterHours.toLong(), 1, MAX_STAY_HOURS, "halfDayAfterHours")
        requireRange(fullDayAfterHours.toLong(), 1, MAX_STAY_HOURS, "fullDayAfterHours")
        requireRange(extensionRequiredAfterHours.toLong(), 1, MAX_STAY_HOURS, "extensionRequiredAfterHours")
        requireRange(halfDayPercent.toLong(), 0, MAX_PERCENT, "halfDayPercent")
        requireRange(fullDayPercent.toLong(), 0, MAX_PERCENT, "fullDayPercent")
        if (halfDayAfterHours >= fullDayAfterHours) {
            invalid("Require halfDayAfterHours < fullDayAfterHours", params = mapOf("field" to "fullDayAfterHours"))
        }
        if (fullDayAfterHours > extensionRequiredAfterHours) {
            invalid("Require fullDayAfterHours <= extensionRequiredAfterHours", params = mapOf("field" to "extensionRequiredAfterHours"))
        }
    }

    override val policyKey get() = BusinessPolicyKey.STAY_SURCHARGE

    override fun fields(): Map<String, Any?> =
        linkedMapOf(
            "earlyCheckInPerHour" to earlyCheckInPerHour,
            "lateCheckOutPerHour" to lateCheckOutPerHour,
            "graceMinutes" to graceMinutes,
            "roundingBlockMinutes" to roundingBlockMinutes,
            "halfDayAfterHours" to halfDayAfterHours,
            "fullDayAfterHours" to fullDayAfterHours,
            "extensionRequiredAfterHours" to extensionRequiredAfterHours,
            "halfDayPercent" to halfDayPercent,
            "fullDayPercent" to fullDayPercent,
            "autoApplyToFolio" to autoApplyToFolio,
        )

    companion object {
        val DEFAULT = StaySurchargeValue(100_000, 100_000, 15, 30, 3, 6, 24, 50, 100, false)
    }
}

/**
 * How long a HOLD booking keeps its rooms. A CONFIRMED booking nobody arrived for becomes a no-show at the business-day
 * close ending its arrival date (`finance.cash_shift_mode.businessDayClosesAt`), not after a number of hours (B36).
 */
data class BookingHoldValue(
    val holdMinutes: Int,
) : BusinessPolicyValue {
    init {
        requireRange(holdMinutes.toLong(), 1, MAX_MINUTES_IN_DAY, "holdMinutes")
    }

    override val policyKey get() = BusinessPolicyKey.BOOKING_HOLD

    override fun fields(): Map<String, Any?> = linkedMapOf("holdMinutes" to holdMinutes)

    companion object {
        val DEFAULT = BookingHoldValue(30)
    }
}

/**
 * The deposit the desk asks for, as a percent of each room's room price. A suggestion: it never blocks a check-in.
 * Turned off, the desk is not asked; money taken early and kept on a no-show work the same.
 */
data class BookingDepositValue(
    val enabled: Boolean,
    val percent: Int,
) : BusinessPolicyValue {
    init {
        requireRange(percent.toLong(), 0, MAX_PERCENT, "percent")
    }

    override val policyKey get() = BusinessPolicyKey.BOOKING_DEPOSIT

    override fun fields(): Map<String, Any?> = linkedMapOf("enabled" to enabled, "percent" to percent)

    companion object {
        val DEFAULT = BookingDepositValue(true, 25)
    }
}

/** VAT percent is an integer 0..100; the legal VN rates (0, 5, 8, 10) are a subset, not enforced here. */
data class VatValue(
    val enabled: Boolean,
    val percent: Int,
) : BusinessPolicyValue {
    init {
        requireRange(percent.toLong(), 0, MAX_PERCENT, "percent")
    }

    override val policyKey get() = BusinessPolicyKey.TAX_VAT

    override fun fields(): Map<String, Any?> = linkedMapOf("enabled" to enabled, "percent" to percent)

    companion object {
        val DEFAULT = VatValue(false, 8)
    }
}

enum class CashShiftMode { OFF, DAILY, HANDOVER }

/**
 * [businessDayClosesAt] is the time of the next morning (before noon) at which a business date's cash day closes: a
 * cash shift still open after it is overdue. Night staff keep the shift they opened past midnight until then. It is
 * the accommodation's one business-day close: CONFIRMED bookings of that date nobody arrived for become no-shows then.
 */
data class CashShiftModeValue(
    val mode: CashShiftMode,
    val businessDayClosesAt: LocalTime,
) : BusinessPolicyValue {
    init {
        requireMinute(businessDayClosesAt, "businessDayClosesAt")
        if (businessDayClosesAt >= LocalTime.NOON) {
            invalid("businessDayClosesAt must be before 12:00", params = mapOf("field" to "businessDayClosesAt"))
        }
    }

    override val policyKey get() = BusinessPolicyKey.FINANCE_CASH_SHIFT_MODE

    override fun fields(): Map<String, Any?> = linkedMapOf("mode" to mode.name, "businessDayClosesAt" to businessDayClosesAt.format(HH_MM))

    companion object {
        // Unconfigured hotels collect cash without requiring shifts; explicit saved modes remain authoritative.
        val DEFAULT = CashShiftModeValue(CashShiftMode.OFF, LocalTime.of(6, 0))
    }
}

enum class EinvoiceIssueMode { MANUAL_DRAFT, PROVIDER_API }

enum class EinvoiceProvider { MISA }

enum class EinvoiceProviderMode { SANDBOX, PRODUCTION }

/** Seller snapshot for e-invoices; text is trimmed, empty means "not configured yet". */
data class EinvoiceConfigValue(
    val issueMode: EinvoiceIssueMode,
    val provider: EinvoiceProvider?,
    val providerMode: EinvoiceProviderMode,
    val sellerName: String,
    val sellerTaxCode: String,
    val sellerAddress: String,
    val sellerPhone: String,
    val sellerEmail: String,
    val sellerBankAccount: String,
    val sellerBankName: String,
    val serial: String,
    val template: String,
) : BusinessPolicyValue {
    init {
        requireText(sellerName, 400, "sellerName")
        requireText(sellerTaxCode, 14, "sellerTaxCode")
        requireText(sellerAddress, 500, "sellerAddress")
        requireText(sellerPhone, 20, "sellerPhone")
        requireText(sellerEmail, 254, "sellerEmail")
        requireText(sellerBankAccount, 50, "sellerBankAccount")
        requireText(sellerBankName, 200, "sellerBankName")
        requireText(serial, 20, "serial")
        requireText(template, 20, "template")
        if (!TAX_CODE.matches(sellerTaxCode)) {
            invalid("sellerTaxCode must contain only digits and hyphens", params = mapOf("field" to "sellerTaxCode"))
        }
        if (!PHONE.matches(sellerPhone)) invalid("sellerPhone is invalid", params = mapOf("field" to "sellerPhone"))
        if (sellerEmail.isNotEmpty() && !EMAIL.matches(sellerEmail)) {
            invalid("sellerEmail is invalid", params = mapOf("field" to "sellerEmail"))
        }
    }

    override val policyKey get() = BusinessPolicyKey.EINVOICE_CONFIG

    override fun fields(): Map<String, Any?> =
        linkedMapOf(
            "issueMode" to issueMode.name,
            "provider" to provider?.name,
            "providerMode" to providerMode.name,
            "sellerName" to sellerName,
            "sellerTaxCode" to sellerTaxCode,
            "sellerAddress" to sellerAddress,
            "sellerPhone" to sellerPhone,
            "sellerEmail" to sellerEmail,
            "sellerBankAccount" to sellerBankAccount,
            "sellerBankName" to sellerBankName,
            "serial" to serial,
            "template" to template,
        )

    companion object {
        // Declared before DEFAULT: companion initializers run in order and DEFAULT validates with them.
        private val TAX_CODE = Regex("^[0-9-]*$")
        private val PHONE = Regex("^[0-9+() .-]*$")
        private val EMAIL = Regex("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$")

        val DEFAULT =
            EinvoiceConfigValue(
                EinvoiceIssueMode.MANUAL_DRAFT,
                null,
                EinvoiceProviderMode.SANDBOX,
                "",
                "",
                "",
                "",
                "",
                "",
                "",
                "",
                "",
            )
    }
}

data class IdentityRetentionValue(
    val purgeAfterCheckoutHours: Int,
    val unusedDeclarationDays: Int,
) : BusinessPolicyValue {
    init {
        requireRange(purgeAfterCheckoutHours.toLong(), 1, MAX_STAY_HOURS, "purgeAfterCheckoutHours")
        requireRange(unusedDeclarationDays.toLong(), 1, MAX_DECLARATION_DAYS, "unusedDeclarationDays")
    }

    override val policyKey get() = BusinessPolicyKey.GUEST_IDENTITY_RETENTION

    override fun fields(): Map<String, Any?> =
        linkedMapOf("purgeAfterCheckoutHours" to purgeAfterCheckoutHours, "unusedDeclarationDays" to unusedDeclarationDays)

    companion object {
        val DEFAULT = IdentityRetentionValue(24, 7)
    }
}

internal const val MAX_MONEY = 100_000_000L
internal const val MAX_PERCENT = 100L
internal const val MAX_MINUTES_IN_DAY = 1_440L
internal const val MAX_STAY_HOURS = 720L
internal const val MAX_DECLARATION_DAYS = 365L
private val HH_MM: DateTimeFormatter = DateTimeFormatter.ofPattern("HH:mm")

private fun requireRange(
    value: Long,
    min: Long,
    max: Long,
    field: String,
) {
    if (value !in min..max) invalid("$field must be between $min and $max", params = mapOf("field" to field))
}

private fun requireMinute(
    value: LocalTime,
    field: String,
) {
    if (value.second != 0 || value.nano != 0) invalid("$field must be a whole minute", params = mapOf("field" to field))
}

private fun requireText(
    value: String,
    maxLength: Int,
    field: String,
) {
    if (value != value.trim() || value.length > maxLength || value.any(Char::isISOControl)) {
        invalid("$field must be trimmed text of at most $maxLength characters", params = mapOf("field" to field))
    }
}

/** Strict reader over plain decoded fields (Int/Long/String/Boolean/null); nothing is coerced. */
private class PolicyFields(
    private val fields: Map<String, Any?>,
    shape: BusinessPolicyValue? = null,
) {
    init {
        if (shape != null) {
            val expected = shape.fields().keys
            fields.keys.firstOrNull { it !in expected }?.let { invalid("Unknown field $it", params = mapOf("field" to it)) }
            expected.firstOrNull { it !in fields }?.let { invalid("$it is required", params = mapOf("field" to it)) }
        }
    }

    fun int(name: String): Int = fields[name] as? Int ?: invalid("$name must be an integer", params = mapOf("field" to name))

    fun money(name: String): Long =
        when (val value = fields[name]) {
            is Int -> value.toLong()
            is Long -> value
            else -> invalid("$name must be an integer", params = mapOf("field" to name))
        }

    fun boolean(name: String): Boolean = fields[name] as? Boolean ?: invalid("$name must be a Boolean", params = mapOf("field" to name))

    fun text(name: String): String = (fields[name] as? String)?.trim() ?: invalid("$name must be a string", params = mapOf("field" to name))

    fun time(name: String): LocalTime {
        val text = fields[name] as? String
        if (text == null || !TIME.matches(text)) invalid("$name must be HH:mm", params = mapOf("field" to name))
        return LocalTime.parse(text, HH_MM)
    }

    inline fun <reified E : Enum<E>> enum(name: String): E =
        nullableEnum<E>(name) ?: invalid("$name is required", params = mapOf("field" to name))

    inline fun <reified E : Enum<E>> nullableEnum(name: String): E? {
        val value = fields[name] ?: return null
        return enumValues<E>().firstOrNull { it.name == value }
            ?: invalid("$name must be one of ${enumValues<E>().joinToString { it.name }}", params = mapOf("field" to name))
    }

    private companion object {
        val TIME = Regex("^([01][0-9]|2[0-3]):[0-5][0-9]$")
    }
}
