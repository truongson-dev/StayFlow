package com.diid.stayflow.dataimport.application.service

import com.diid.stayflow.dataimport.application.port.inbound.DownloadImportTemplateUseCase
import com.diid.stayflow.dataimport.application.port.outbound.ImportTemplateWriter
import com.diid.stayflow.dataimport.application.port.outbound.ImportUnitOfWork
import com.diid.stayflow.dataimport.application.port.outbound.TemplateContent
import com.diid.stayflow.dataimport.application.port.outbound.TemplateRow
import com.diid.stayflow.dataimport.application.query.DownloadImportTemplateQuery
import com.diid.stayflow.dataimport.application.result.ImportTemplateResult
import com.diid.stayflow.dataimport.domain.model.ImportColumn
import com.diid.stayflow.dataimport.domain.model.ImportLabels
import com.diid.stayflow.dataimport.domain.model.ImportSheet

/**
 * The template, filled with the hotel's active records so the owner adds to what is there and changes what is wrong.
 * It holds only the sheets the actor may import, and only those catalogs are read.
 */
class DownloadImportTemplateService(
    private val access: ImportAccess,
    private val runner: ImportRunner,
    private val work: ImportUnitOfWork,
    private val writer: ImportTemplateWriter,
) : DownloadImportTemplateUseCase {
    override fun execute(query: DownloadImportTemplateQuery): ImportTemplateResult =
        dataImportOperation {
            val allowed = access.allowedSheets(query.accommodationId)
            val book = work.dryRun { runner.load(query.accommodationId, allowed) }
            ImportTemplateResult(
                FILE_NAME,
                writer.write(
                    TemplateContent(
                        allowed.associateWith { sheet ->
                            rows(sheet, book).map(::TemplateRow)
                        },
                    ),
                ),
            )
        }

    private fun rows(
        sheet: ImportSheet,
        book: ImportBook,
    ): List<Map<ImportColumn, String>> =
        when (sheet) {
            ImportSheet.FLOORS -> {
                book.floors().filter { it.active }.map {
                    cells(
                        ImportColumn.FLOOR_CODE to it.code,
                        ImportColumn.FLOOR_NAME to it.name,
                        ImportColumn.FLOOR_ORDER to it.order.toString(),
                    )
                }
            }

            ImportSheet.ROOM_TYPES -> {
                book.roomTypes().filter { it.active }.map {
                    cells(
                        ImportColumn.ROOM_TYPE_CODE to it.code,
                        ImportColumn.ROOM_TYPE_NAME to it.name,
                        ImportColumn.STANDARD_ADULT to it.standardAdult.toString(),
                        ImportColumn.STANDARD_CHILDREN to it.standardChildren.toString(),
                        ImportColumn.MAX_ADULT to it.maxAdult.toString(),
                        ImportColumn.MAX_CHILDREN to it.maxChildren.toString(),
                        ImportColumn.PRICE_DAY to it.rate?.day?.toString(),
                        ImportColumn.PRICE_FIRST_HOUR to it.rate?.firstHour?.toString(),
                        ImportColumn.PRICE_EXTRA_HOUR to it.rate?.extraHour?.toString(),
                        ImportColumn.PRICE_OVERNIGHT to it.rate?.overnight?.toString(),
                    )
                }
            }

            ImportSheet.ROOMS -> {
                val roomTypes = book.roomTypes().associateBy { it.id }
                val floors = book.floors().associateBy { it.id }
                book.rooms().filter { it.active }.map {
                    cells(
                        ImportColumn.ROOM_CODE to it.code,
                        ImportColumn.ROOM_NAME to it.name,
                        ImportColumn.ROOM_ROOM_TYPE to roomTypes[it.roomTypeId]?.code,
                        ImportColumn.ROOM_FLOOR to floors[it.floorId]?.code,
                    )
                }
            }

            ImportSheet.ITEMS -> {
                book.items().filter { it.active }.map {
                    cells(
                        ImportColumn.ITEM_CODE to it.code,
                        ImportColumn.ITEM_NAME to it.name,
                        ImportColumn.ITEM_TYPE to ImportLabels.itemTypes[it.type],
                        ImportColumn.ITEM_GROUP to ImportLabels.itemGroups[it.group],
                        ImportColumn.ITEM_UNIT to it.unit,
                        ImportColumn.ITEM_PRICE to it.price.toString(),
                        ImportColumn.ITEM_VAT to ImportLabels.yesNo(it.hasVat),
                        ImportColumn.ITEM_LOW_THRESHOLD to it.lowThreshold.toString(),
                    )
                }
            }

            ImportSheet.SUPPLIERS -> {
                book.suppliers().filter { it.active }.map {
                    cells(
                        ImportColumn.SUPPLIER_CODE to it.code,
                        ImportColumn.SUPPLIER_NAME to it.name,
                        ImportColumn.SUPPLIER_PHONE to it.phone,
                        ImportColumn.SUPPLIER_EMAIL to it.email,
                        ImportColumn.SUPPLIER_TAX_CODE to it.taxCode,
                        ImportColumn.SUPPLIER_ADDRESS to it.address,
                        ImportColumn.SUPPLIER_NOTE to it.note,
                    )
                }
            }
        }

    private fun cells(vararg values: Pair<ImportColumn, String?>): Map<ImportColumn, String> =
        values.mapNotNull { (column, value) -> value?.let { column to it } }.toMap()

    private companion object {
        const val FILE_NAME = "stayflow-mau-nhap-du-lieu.xlsx"
    }
}
