package com.diid.stayflow.dataimport.domain.model

/** The words the template shows for coded values, the same ones the console shows. */
object ImportLabels {
    val itemTypes = linkedMapOf("GOODS" to "Hàng hóa", "SERVICE" to "Dịch vụ")
    val itemGroups =
        linkedMapOf(
            "FNB" to "Ăn uống",
            "MINIBAR" to "Minibar",
            "SPA" to "Spa",
            "LAUNDRY" to "Giặt ủi",
            "TRANSPORT" to "Đưa đón",
            "OTHER" to "Khác",
        )
    const val YES = "Có"
    const val NO = "Không"

    fun yesNo(value: Boolean) = if (value) YES else NO
}
