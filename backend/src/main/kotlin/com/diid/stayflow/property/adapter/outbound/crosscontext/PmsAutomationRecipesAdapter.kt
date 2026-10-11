package com.diid.stayflow.property.adapter.outbound.crosscontext

import com.diid.stayflow.pmsautomation.application.port.inbound.ReadConfirmedRecipeUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyPmsRecipes

class PmsAutomationRecipesAdapter(
    private val recipes: ReadConfirmedRecipeUseCase,
) : PropertyPmsRecipes {
    override fun confirmed(accommodationId: String) = recipes.execute(accommodationId)
}
