package com.diid.stayflow.analytic.application.result

/** Cases that started in one hotel-local hour of the day, summed over the window and split by the tone of the case. */
data class ProcessLoadHourResult(
    val hour: Int,
    val good: Int,
    val watch: Int,
    val warn: Int,
    val bad: Int,
    /** Cases none of whose steps has a standard. */
    val none: Int,
)

data class ProcessLoadResult(
    val processId: String,
    val days: Int,
    val totalCases: Int,
    /** Only hours with at least one case, ascending. */
    val hours: List<ProcessLoadHourResult>,
)
