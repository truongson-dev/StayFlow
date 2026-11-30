package com.diid.stayflow.dataimport.domain.service

import com.diid.stayflow.dataimport.domain.model.FloorRecord
import com.diid.stayflow.dataimport.domain.model.ImportColumn
import com.diid.stayflow.dataimport.domain.model.ImportLimits
import com.diid.stayflow.dataimport.domain.model.ImportRecord
import com.diid.stayflow.dataimport.domain.model.ImportRow
import com.diid.stayflow.dataimport.domain.model.ImportSheet
import com.diid.stayflow.dataimport.domain.model.ItemRecord
import com.diid.stayflow.dataimport.domain.model.RoomRecord
import com.diid.stayflow.dataimport.domain.model.RoomTypeRecord
import com.diid.stayflow.dataimport.domain.model.RowReason
import com.diid.stayflow.dataimport.domain.model.RowRejected
import com.diid.stayflow.dataimport.domain.model.SupplierRecord
import com.diid.stayflow.dataimport.domain.model.Text

/** Reads the text of a row into typed values, refusing the row with the cell to fix when a value cannot be read. */
object RowParser {
    private const val MAX_COUNT = 999_999_999L
    private const val MAX_MONEY = 100_000_000_000L
    private val thousands = Regex("^\\d{1,3}([.,]\\d{3})+$")
    private val wholeDecimal = Regex("^(\\d+)[.,]0+$")
    private val groupedDecimal = Regex("^(\\d{1,3}(?:,\\d{3})+)\\.0+$|^(\\d{1,3}(?:\\.\\d{3})+),0+$")
    private val digits = Regex("^\\d+$")
    private val currencyMark = Regex("(?i)\\s*(vnd|vnđ|đ|₫)$")
    private val itemTypes = mapOf("hang hoa" to "GOODS", "goods" to "GOODS", "dich vu" to "SERVICE", "service" to "SERVICE")
    private val itemGroups =
        mapOf(
            "an uong" to "FNB",
            "fnb" to "FNB",
            "minibar" to "MINIBAR",
            "spa" to "SPA",
            "giat ui" to "LAUNDRY",
            "laundry" to "LAUNDRY",
            "dua don" to "TRANSPORT",
            "transport" to "TRANSPORT",
            "khac" to "OTHER",
            "other" to "OTHER",
        )
    private val yes = setOf("co", "yes", "true", "1", "x", "y")
    private val no = setOf("khong", "no", "false", "0", "n")

    fun parse(row: ImportRow): ImportRecord {
        row.cells.forEach { (column, value) ->
            if (value.length > ImportLimits.MAX_CELL_CHARS) reject("DATA_IMPORT_VALUE_TOO_LONG", column)
        }
        return when (row.sheet) {
            ImportSheet.FLOORS -> {
                FloorRecord(
                    row,
                    required(row, ImportColumn.FLOOR_CODE),
                    required(row, ImportColumn.FLOOR_NAME),
                    whole(row, ImportColumn.FLOOR_ORDER),
                )
            }

            ImportSheet.ROOM_TYPES -> {
                RoomTypeRecord(
                    row,
                    required(row, ImportColumn.ROOM_TYPE_CODE),
                    required(row, ImportColumn.ROOM_TYPE_NAME),
                    whole(row, ImportColumn.STANDARD_ADULT),
                    whole(row, ImportColumn.STANDARD_CHILDREN),
                    whole(row, ImportColumn.MAX_ADULT),
                    whole(row, ImportColumn.MAX_CHILDREN),
                    money(row, ImportColumn.PRICE_DAY),
                    money(row, ImportColumn.PRICE_FIRST_HOUR),
                    money(row, ImportColumn.PRICE_EXTRA_HOUR),
                    money(row, ImportColumn.PRICE_OVERNIGHT),
                )
            }

            ImportSheet.ROOMS -> {
                RoomRecord(
                    row,
                    required(row, ImportColumn.ROOM_CODE),
                    row.cells[ImportColumn.ROOM_NAME],
                    row.cells[ImportColumn.ROOM_ROOM_TYPE],
                    row.cells[ImportColumn.ROOM_FLOOR],
                )
            }

            ImportSheet.ITEMS -> {
                ItemRecord(
                    row,
                    row.cells[ImportColumn.ITEM_CODE],
                    required(row, ImportColumn.ITEM_NAME),
                    choice(row, ImportColumn.ITEM_TYPE, itemTypes),
                    choice(row, ImportColumn.ITEM_GROUP, itemGroups),
                    row.cells[ImportColumn.ITEM_UNIT],
                    money(row, ImportColumn.ITEM_PRICE),
                    yesNo(row, ImportColumn.ITEM_VAT),
                    whole(row, ImportColumn.ITEM_LOW_THRESHOLD),
                )
            }

            ImportSheet.SUPPLIERS -> {
                SupplierRecord(
                    row,
                    row.cells[ImportColumn.SUPPLIER_CODE],
                    required(row, ImportColumn.SUPPLIER_NAME),
                    row.cells[ImportColumn.SUPPLIER_PHONE],
                    row.cells[ImportColumn.SUPPLIER_EMAIL],
                    row.cells[ImportColumn.SUPPLIER_TAX_CODE],
                    row.cells[ImportColumn.SUPPLIER_ADDRESS],
                    row.cells[ImportColumn.SUPPLIER_NOTE],
                )
            }
        }
    }

    private fun reject(
        code: String,
        column: ImportColumn,
        params: Map<String, Any> = emptyMap(),
    ): Nothing = throw RowRejected(RowReason(code, column, params))

    private fun required(
        row: ImportRow,
        column: ImportColumn,
    ): String = row.cells[column] ?: reject("DATA_IMPORT_REQUIRED_VALUE", column)

    private fun whole(
        row: ImportRow,
        column: ImportColumn,
    ): Int? {
        val text = row.cells[column] ?: return null
        val number = integer(text) ?: reject("DATA_IMPORT_INVALID_NUMBER", column)
        if (number > MAX_COUNT) reject("DATA_IMPORT_INVALID_NUMBER", column)
        return number.toInt()
    }

    private fun money(
        row: ImportRow,
        column: ImportColumn,
    ): Long? {
        val text = row.cells[column] ?: return null
        val number = integer(text.replace(currencyMark, "").trim()) ?: reject("DATA_IMPORT_INVALID_NUMBER", column)
        if (number > MAX_MONEY) reject("DATA_IMPORT_INVALID_NUMBER", column)
        return number
    }

    /** A whole number, with or without thousands separators or a trailing zero decimal; anything else is null. */
    private fun integer(text: String): Long? {
        val clean = text.trim()
        val plain =
            when {
                digits.matches(clean) -> {
                    clean
                }

                thousands.matches(clean) -> {
                    clean.replace(".", "").replace(",", "")
                }

                else -> {
                    wholeDecimal.matchEntire(clean)?.groupValues?.get(1)
                        ?: groupedDecimal
                            .matchEntire(
                                clean,
                            )?.groupValues
                            ?.drop(1)
                            ?.first { it.isNotEmpty() }
                            ?.replace(".", "")
                            ?.replace(",", "")
                }
            } ?: return null
        return plain.toLongOrNull()
    }

    private fun choice(
        row: ImportRow,
        column: ImportColumn,
        options: Map<String, String>,
    ): String? {
        val text = row.cells[column] ?: return null
        return options[Text.key(text)] ?: reject("DATA_IMPORT_INVALID_CHOICE", column, mapOf("value" to text))
    }

    private fun yesNo(
        row: ImportRow,
        column: ImportColumn,
    ): Boolean? {
        val text = row.cells[column] ?: return null
        val key = Text.key(text)
        return when (key) {
            in yes -> true
            in no -> false
            else -> reject("DATA_IMPORT_INVALID_CHOICE", column, mapOf("value" to text))
        }
    }
}
