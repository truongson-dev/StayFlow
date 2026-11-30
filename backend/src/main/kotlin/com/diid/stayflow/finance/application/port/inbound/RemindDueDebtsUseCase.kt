package com.diid.stayflow.finance.application.port.inbound

/** Scheduled entry point: announces the supplier payables that fall due within a day or are overdue; returns how many were announced. */
fun interface RemindDueDebtsUseCase {
    fun execute(): Int
}
