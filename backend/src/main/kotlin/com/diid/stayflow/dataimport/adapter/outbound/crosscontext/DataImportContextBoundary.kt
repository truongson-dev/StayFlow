package com.diid.stayflow.dataimport.adapter.outbound.crosscontext

import com.diid.stayflow.dataimport.domain.exception.DataImportFailure
import com.diid.stayflow.dataimport.domain.exception.DataImportFailureKind
import com.diid.stayflow.inventory.application.result.InventoryOperationException
import com.diid.stayflow.pricing.application.result.PricingOperationException
import com.diid.stayflow.property.application.result.PropertyContextException

/**
 * Refusals of the contexts an import writes through become import failures that keep the owner's code, so a refused
 * row says what the owner's own screen would say. Any other failure is an unavailable context.
 */
internal fun <T> dataImportContext(block: () -> T): T =
    try {
        block()
    } catch (failure: DataImportFailure) {
        throw failure
    } catch (failure: PropertyContextException) {
        throw DataImportFailure(failure.code, kindOf(failure.kind), failure.message, failure.params)
    } catch (failure: PricingOperationException) {
        throw DataImportFailure(failure.code, kindOf(failure.kind.name), failure.message ?: failure.code, failure.params)
    } catch (failure: InventoryOperationException) {
        throw DataImportFailure(failure.code, kindOf(failure.kind.name), failure.message ?: failure.code, failure.params)
    } catch (failure: RuntimeException) {
        throw DataImportFailure("DATA_IMPORT_UNAVAILABLE", DataImportFailureKind.UNAVAILABLE, "Required context is unavailable")
    }

private fun kindOf(name: String): DataImportFailureKind =
    DataImportFailureKind.entries.firstOrNull { it.name == name } ?: DataImportFailureKind.UNAVAILABLE
