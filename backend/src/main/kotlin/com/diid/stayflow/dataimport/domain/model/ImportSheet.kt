package com.diid.stayflow.dataimport.domain.model

/** What a cell holds; decides how its text is read. */
enum class CellKind { TEXT, WHOLE_NUMBER, MONEY, YES_NO, ITEM_TYPE, ITEM_GROUP }

/** The five catalogs a hotel can fill in bulk, in the order they must be imported (later ones refer to earlier ones). */
enum class ImportSheet(
    val title: String,
    /** What the sheet holds, in the words a hotel owner uses. */
    val meaning: String,
) {
    FLOORS("Tầng", "Các tầng của khách sạn."),
    ROOM_TYPES("Hạng phòng", "Các hạng phòng, sức chứa và bốn mức giá."),
    ROOMS("Phòng", "Các phòng, mỗi phòng thuộc một hạng phòng và một tầng."),
    ITEMS("Mặt hàng", "Hàng hóa và dịch vụ bán cho khách."),
    SUPPLIERS("Nhà cung cấp", "Những nơi khách sạn nhập hàng."),
    ;

    val columns: List<ImportColumn> get() = ImportColumn.entries.filter { it.sheet == this }

    companion object {
        fun byTitle(title: String): ImportSheet? = entries.firstOrNull { Text.same(it.title, title) }
    }
}

/**
 * One column of a sheet. [header] is the exact title written in the template and the only title read from a template
 * file. [system] marks codes StayFlow generates: the template carries them to find a record again, a file from another
 * system never maps onto them.
 */
enum class ImportColumn(
    val sheet: ImportSheet,
    val header: String,
    val kind: CellKind,
    val required: Boolean,
    val meaning: String,
    val system: Boolean = false,
) {
    FLOOR_CODE(ImportSheet.FLOORS, "Mã tầng", CellKind.TEXT, true, "Mã ngắn của tầng, ví dụ T1."),
    FLOOR_NAME(ImportSheet.FLOORS, "Tên tầng", CellKind.TEXT, true, "Tên tầng, ví dụ Tầng 1."),
    FLOOR_ORDER(ImportSheet.FLOORS, "Thứ tự", CellKind.WHOLE_NUMBER, false, "Số thứ tự sắp xếp tầng, tầng thấp trước."),

    ROOM_TYPE_CODE(ImportSheet.ROOM_TYPES, "Mã hạng phòng", CellKind.TEXT, true, "Mã ngắn của hạng phòng, ví dụ DLX."),
    ROOM_TYPE_NAME(ImportSheet.ROOM_TYPES, "Tên hạng phòng", CellKind.TEXT, true, "Tên hạng phòng, ví dụ Deluxe."),
    STANDARD_ADULT(ImportSheet.ROOM_TYPES, "Người lớn tiêu chuẩn", CellKind.WHOLE_NUMBER, false, "Số người lớn ở tiêu chuẩn."),
    STANDARD_CHILDREN(ImportSheet.ROOM_TYPES, "Trẻ em tiêu chuẩn", CellKind.WHOLE_NUMBER, false, "Số trẻ em ở tiêu chuẩn."),
    MAX_ADULT(ImportSheet.ROOM_TYPES, "Người lớn tối đa", CellKind.WHOLE_NUMBER, false, "Số người lớn tối đa."),
    MAX_CHILDREN(ImportSheet.ROOM_TYPES, "Trẻ em tối đa", CellKind.WHOLE_NUMBER, false, "Số trẻ em tối đa."),
    PRICE_DAY(ImportSheet.ROOM_TYPES, "Giá theo ngày", CellKind.MONEY, false, "Giá một ngày lưu trú, bằng đồng."),
    PRICE_FIRST_HOUR(ImportSheet.ROOM_TYPES, "Giá giờ đầu", CellKind.MONEY, false, "Giá giờ đầu khi thuê theo giờ, bằng đồng."),
    PRICE_EXTRA_HOUR(
        ImportSheet.ROOM_TYPES,
        "Giá mỗi giờ tiếp theo",
        CellKind.MONEY,
        false,
        "Giá mỗi giờ sau giờ đầu, bằng đồng.",
    ),
    PRICE_OVERNIGHT(ImportSheet.ROOM_TYPES, "Giá qua đêm", CellKind.MONEY, false, "Giá một đêm, bằng đồng."),

    ROOM_CODE(ImportSheet.ROOMS, "Mã phòng", CellKind.TEXT, true, "Số hoặc mã phòng, ví dụ 101."),
    ROOM_NAME(ImportSheet.ROOMS, "Tên phòng", CellKind.TEXT, false, "Tên gọi khác của phòng, nếu có."),
    ROOM_ROOM_TYPE(ImportSheet.ROOMS, "Hạng phòng", CellKind.TEXT, false, "Mã hạng phòng của phòng này."),
    ROOM_FLOOR(ImportSheet.ROOMS, "Tầng", CellKind.TEXT, false, "Mã tầng của phòng này."),

    ITEM_CODE(ImportSheet.ITEMS, "Mã mặt hàng", CellKind.TEXT, false, "Mã do hệ thống tạo; để trống khi thêm mới.", system = true),
    ITEM_NAME(ImportSheet.ITEMS, "Tên mặt hàng", CellKind.TEXT, true, "Tên hàng hóa hoặc dịch vụ."),
    ITEM_TYPE(ImportSheet.ITEMS, "Loại", CellKind.ITEM_TYPE, false, "Hàng hóa hoặc Dịch vụ."),
    ITEM_GROUP(ImportSheet.ITEMS, "Nhóm", CellKind.ITEM_GROUP, false, "Ăn uống, Minibar, Spa, Giặt ủi, Đưa đón hoặc Khác."),
    ITEM_UNIT(ImportSheet.ITEMS, "Đơn vị tính", CellKind.TEXT, false, "Đơn vị bán, ví dụ chai, gói, lần."),
    ITEM_PRICE(ImportSheet.ITEMS, "Giá bán (VND)", CellKind.MONEY, false, "Giá bán cho khách, bằng đồng."),
    ITEM_VAT(ImportSheet.ITEMS, "Có thuế VAT", CellKind.YES_NO, false, "Có hoặc Không."),
    ITEM_LOW_THRESHOLD(
        ImportSheet.ITEMS,
        "Ngưỡng cảnh báo sắp hết",
        CellKind.WHOLE_NUMBER,
        false,
        "Tồn kho thấp hơn số này thì báo sắp hết.",
    ),

    SUPPLIER_CODE(
        ImportSheet.SUPPLIERS,
        "Mã nhà cung cấp",
        CellKind.TEXT,
        false,
        "Mã do hệ thống tạo; để trống khi thêm mới.",
        system = true,
    ),
    SUPPLIER_NAME(ImportSheet.SUPPLIERS, "Tên nhà cung cấp", CellKind.TEXT, true, "Tên nhà cung cấp."),
    SUPPLIER_PHONE(ImportSheet.SUPPLIERS, "Số điện thoại", CellKind.TEXT, false, "Số điện thoại liên hệ."),
    SUPPLIER_EMAIL(ImportSheet.SUPPLIERS, "Email", CellKind.TEXT, false, "Địa chỉ email."),
    SUPPLIER_TAX_CODE(ImportSheet.SUPPLIERS, "Mã số thuế", CellKind.TEXT, false, "Mã số thuế."),
    SUPPLIER_ADDRESS(ImportSheet.SUPPLIERS, "Địa chỉ", CellKind.TEXT, false, "Địa chỉ."),
    SUPPLIER_NOTE(ImportSheet.SUPPLIERS, "Ghi chú", CellKind.TEXT, false, "Ghi chú."),
    ;

    companion object {
        fun byName(name: String): ImportColumn? = entries.firstOrNull { it.name == name }
    }
}
