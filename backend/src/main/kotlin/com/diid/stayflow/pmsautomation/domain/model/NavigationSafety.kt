package com.diid.stayflow.pmsautomation.domain.model

import java.text.Normalizer

/**
 * How sure a Guard must be that an action is navigation only, by what the action can do: a CLICK may write; a HOVER
 * only moves the pointer; a RECORD_ROW is a click on one record's row of a list this run already found and read
 * ([NavigationSafety.recordRow]), which opens that record in its table.
 */
enum class GuardBar { CLICK, HOVER, RECORD_ROW }

/**
 * Server-side refusal of controls that change PMS data, whatever the model or the client
 * Guard answers. Navigation only opens screens: a click whose label begins with a business
 * verb (save, pay, check out, delete, create, sync, print, export, sign out...) is refused
 * before any model call. Hovering never commits, so HOVER is not refused. Exact "Hủy" /
 * "Cancel" closes a form and stays allowed; "Hủy đặt phòng" (with an object) is refused.
 * Inside a dialog or a form (the Extension keeps the enclosing dialog in a control's
 * ancestors however deep it sits), confirmation words ("Đồng ý", "OK", "Có") and the
 * bare "Đặt phòng" that submits a booking form are refused as well; outside them
 * "Đặt phòng" is the menu entry or the button that opens that form.
 */
object NavigationSafety {
    // Whole leading words, accent-insensitive ("Xoá" = "Xóa" = "xoa"); compared after normalize().
    private val verbs =
        listOf(
            // Vietnamese
            "luu",
            "xoa",
            "thanh toan",
            "thu tien",
            "tra phong",
            "nhan phong",
            "check in",
            "check out",
            "checkin",
            "checkout",
            "them",
            "tao",
            "cap nhat",
            "gui",
            "xac nhan",
            "duyet",
            "phe duyet",
            "dang xuat",
            "dang ky",
            "chuyen phong",
            "doi phong",
            "hoan tien",
            "hoan tra",
            "dat coc",
            "khoa",
            "mo khoa",
            "vo hieu",
            "kich hoat",
            "dong bo",
            "nhap file",
            "nhap du lieu",
            "xuat file",
            "xuat excel",
            "in",
            "tai xuong",
            "tai len",
            "ap dung",
            "dong y",
            "gop",
            "tach",
            "ghep",
            "dat lai",
            "khoi phuc",
            "ket thuc",
            "dong ca",
            "chot",
            "ban giao",
            "phu thu",
            // English
            "save",
            "delete",
            "remove",
            "pay",
            "check-in",
            "check-out",
            "add",
            "create",
            "new",
            "update",
            "send",
            "submit",
            "confirm",
            "approve",
            "log out",
            "logout",
            "sign out",
            "sign up",
            "register",
            "export",
            "import",
            "print",
            "download",
            "upload",
            "apply",
            "refund",
            "transfer",
            "merge",
            "split",
            "reset",
            "restore",
            "archive",
            "sync",
        ).map { it.split(" ") }

    // A bare cancel dismisses a form; with an object it cancels a record.
    private val cancels = setOf("huy", "cancel")

    // Confirmation answers commit whatever the dialog asked; the bare booking label submits its form.
    private val confirmations = setOf("dong y", "ok", "co", "yes", "tiep tuc", "continue", "dat phong")
    private val containers = setOf("dialog", "alertdialog", "form")
    private val tables = setOf("grid", "table", "treegrid")

    // What one record's row never holds: a control (a button inside it may delete or pay), a header (a header row), a
    // form or dialog, or rows and tables of its own (a group of records).
    private val notRecord = NavigationScreen.controls + containers + tables + setOf("row", "columnheader")
    private val accents = Regex("\\p{M}+")
    private val nonWord = Regex("[^\\p{L}\\p{N}-]+")

    fun refuses(
        action: NavigationAction,
        candidate: NavigationCandidate,
    ): Boolean {
        if (action.kind != "CLICK") return false
        val contained = candidate.ancestors.any { it.role in containers }
        return listOf(candidate.name, candidate.text).map(::words).any { label ->
            label.isNotEmpty() &&
                (
                    verbs.any { verb -> label.size >= verb.size && label.subList(0, verb.size) == verb } ||
                        (label.first() in cancels && label.size > 1) ||
                        label.lastOrNull() == "moi" ||
                        (contained && label.joinToString(" ") in confirmations)
                )
        }
    }

    /**
     * Whether [action] clicks one record's row: a row inside a table, outside any dialog or form, that holds nothing
     * but its cells and their words ([notRecord]; its selection box is not counted, see [NavigationCandidate.holds]),
     * and that [refuses] lets through.
     */
    fun recordRow(
        action: NavigationAction,
        candidate: NavigationCandidate,
    ): Boolean =
        action.kind == "CLICK" &&
            candidate.role == "row" &&
            candidate.enclosing.any { it in tables } &&
            candidate.enclosing.none { it in containers } &&
            candidate.holds.none { it in notRecord } &&
            !refuses(action, candidate)

    /**
     * The bar a Guard on [action] must clear. A record's row clears the lower [GuardBar.RECORD_ROW] only on a screen
     * where this run found its goal and read a field ([listRead], asked only for such a row); any other click keeps
     * [GuardBar.CLICK].
     */
    fun bar(
        action: NavigationAction,
        candidate: NavigationCandidate,
        listRead: () -> Boolean,
    ): GuardBar =
        when {
            action.kind == "HOVER" -> GuardBar.HOVER
            recordRow(action, candidate) && listRead() -> GuardBar.RECORD_ROW
            else -> GuardBar.CLICK
        }

    /** Lowercase words without accents, icons or punctuation: " Phòng mới" -> [phong, moi]. */
    private fun words(value: String): List<String> =
        Normalizer
            .normalize(value.replace('đ', 'd').replace('Đ', 'D'), Normalizer.Form.NFD)
            .replace(accents, "")
            .lowercase()
            .split(nonWord)
            .filter { it.isNotEmpty() && it != "-" }
}
