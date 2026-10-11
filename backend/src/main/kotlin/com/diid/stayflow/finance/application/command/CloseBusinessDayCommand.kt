package com.diid.stayflow.finance.application.command

import java.time.LocalDate

data class CloseBusinessDayCommand(
    val accommodationId: String,
    val expectedDate: LocalDate,
    val note: String? = null,
)
