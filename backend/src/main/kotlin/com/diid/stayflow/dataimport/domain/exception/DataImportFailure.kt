package com.diid.stayflow.dataimport.domain.exception

enum class DataImportFailureKind {
    INVALID_INPUT,
    UNAUTHENTICATED,
    FORBIDDEN,
    NOT_FOUND,
    CONFLICT,
    PAYLOAD_TOO_LARGE,
    UNAVAILABLE,
}

/** Domain failure of an import; [code] is the client contract and [params] never carry personal data. */
class DataImportFailure(
    val code: String,
    val kind: DataImportFailureKind,
    message: String,
    val params: Map<String, Any> = emptyMap(),
) : RuntimeException(message) {
    /** A refusal of one row that leaves the others importable; anything else stops the whole import. */
    val isRowLevel: Boolean
        get() =
            kind in
                setOf(
                    DataImportFailureKind.INVALID_INPUT,
                    DataImportFailureKind.CONFLICT,
                    DataImportFailureKind.NOT_FOUND,
                    DataImportFailureKind.FORBIDDEN,
                )
}

fun invalid(
    message: String,
    code: String = "DATA_IMPORT_INVALID_INPUT",
    params: Map<String, Any> = emptyMap(),
): Nothing = throw DataImportFailure(code, DataImportFailureKind.INVALID_INPUT, message, params)

fun conflict(
    message: String,
    code: String,
    params: Map<String, Any> = emptyMap(),
): Nothing = throw DataImportFailure(code, DataImportFailureKind.CONFLICT, message, params)
