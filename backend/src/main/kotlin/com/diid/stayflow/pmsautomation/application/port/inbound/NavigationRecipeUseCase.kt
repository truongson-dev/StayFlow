package com.diid.stayflow.pmsautomation.application.port.inbound

import com.diid.stayflow.pmsautomation.application.command.RecipeSectionCommand
import com.diid.stayflow.pmsautomation.application.result.NavigationRecipeResult

/** Reading recipes of one hotel's PMS origin: learned as a draft, confirmed by a person, then read by code. */
interface NavigationRecipeUseCase {
    /** The draft and the active recipe, when there are. */
    fun recipes(
        accommodationId: String,
        origin: String,
    ): List<NavigationRecipeResult>

    /** Saves the learned sections as the new draft, with their routes copied from the learned graph. */
    fun draft(
        accommodationId: String,
        origin: String,
        sections: List<RecipeSectionCommand>,
    ): NavigationRecipeResult

    /** Makes the draft [version] with content [hash] the active recipe. */
    fun confirm(
        accommodationId: String,
        origin: String,
        version: Int,
        hash: String,
    ): NavigationRecipeResult
}
