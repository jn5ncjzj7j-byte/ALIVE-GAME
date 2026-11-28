import React from 'react';
import { Hammer, Package, Share2, ShieldPlus, Utensils, X } from 'lucide-react';
import { CRAFT_RECIPES, CraftRecipe, ITEMS, ItemId } from '../shared/survivalTypes';

interface BackpackModalProps {
  inventory: Partial<Record<ItemId, number>>;
  equippedItem: ItemId | null;
  onClose: () => void;
  onUseOrConsume: (itemId: ItemId) => void;
  onEquip: (itemId: ItemId) => void;
  onDropItem: (itemId: ItemId) => void;
  onCraft: (recipe: CraftRecipe) => void;
}

export const BackpackModal: React.FC<BackpackModalProps> = ({
  inventory,
  equippedItem,
  onClose,
  onUseOrConsume,
  onEquip,
  onDropItem,
  onCraft,
}) => {
  const entries = (Object.entries(inventory) as Array<[ItemId, number]>).filter(
    ([, count]) => count > 0,
  );

  const canCraft = (recipe: CraftRecipe): boolean => {
    return recipe.ingredients.every((ing) => (inventory[ing.itemId] ?? 0) >= ing.count);
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-4">
      <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0e1712] text-[#eceae2] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-3">
            <Package className="h-5 w-5 text-[#a3b18a]" />
            <div>
              <h2 className="font-display text-lg font-bold tracking-tight">Expedition Backpack</h2>
              <p className="text-xs text-[#9aa89b]">
                Equip tools, eat rations, treat wounds, or craft survival gear.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-white/15 bg-white/5 text-[#dad7cd] hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Two-column body */}
        <div className="survival-scroll grid flex-1 gap-5 overflow-y-auto p-5 md:grid-cols-2">
          {/* Inventory Column */}
          <div>
            <h3 className="mb-3 text-sm font-semibold text-[#cad2c5]">
              Supplies ({entries.length} types)
            </h3>
            {entries.length === 0 ? (
              <div className="rounded-xl border border-white/10 bg-[#132018] p-6 text-center text-sm text-[#8a998c]">
                Your pack is empty. Gather sticks, river stones, herbs, and coconuts from the jungle.
              </div>
            ) : (
              <div className="space-y-2.5">
                {entries.map(([itemId, count]) => {
                  const def = ITEMS[itemId];
                  const isEquipped = equippedItem === itemId;
                  return (
                    <div
                      key={itemId}
                      className="flex flex-col gap-2 rounded-xl border border-white/10 bg-[#14221a] p-3.5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-[#f1efe7]">{def.name}</span>
                            <span className="font-mono-tabular text-xs text-[#a3b18a]">×{count}</span>
                            {isEquipped && (
                              <span className="text-xs font-medium text-[#ffd166]">· Equipped</span>
                            )}
                          </div>
                          <p className="mt-0.5 text-xs text-[#9aa89b]">{def.description}</p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {def.equippable && (
                          <button
                            type="button"
                            onClick={() => onEquip(itemId)}
                            className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                              isEquipped
                                ? 'bg-[#e09f3e] text-[#0c140e]'
                                : 'border border-white/15 bg-white/5 text-[#eceae2] hover:bg-white/10'
                            }`}
                          >
                            {isEquipped ? 'In Hand' : 'Equip'}
                          </button>
                        )}
                        {def.consumable && (
                          <button
                            type="button"
                            onClick={() => onUseOrConsume(itemId)}
                            className="flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#588157] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#6a9968]"
                          >
                            {def.category === 'medicine' ? (
                              <ShieldPlus className="h-3.5 w-3.5" />
                            ) : (
                              <Utensils className="h-3.5 w-3.5" />
                            )}
                            <span>{def.category === 'medicine' ? 'Apply' : 'Consume'}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onDropItem(itemId)}
                          className="ml-auto flex min-h-[36px] items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-[#b5c2b6] hover:bg-white/5"
                          title="Drop 1 on ground for teammates"
                        >
                          <Share2 className="h-3.5 w-3.5" />
                          <span>Drop 1</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Crafting Bench Column */}
          <div>
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-[#cad2c5]">
              <Hammer className="h-4 w-4 text-[#e09f3e]" />
              <span>Field Crafting</span>
            </h3>
            <div className="space-y-2.5">
              {CRAFT_RECIPES.map((recipe) => {
                const out = ITEMS[recipe.output];
                const craftable = canCraft(recipe);
                return (
                  <div
                    key={recipe.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#14221a] p-3.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-[#f1efe7]">{out.name}</div>
                      <p className="mt-0.5 text-xs text-[#9aa89b]">{recipe.note}</p>
                      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                        {recipe.ingredients.map((ing) => {
                          const have = inventory[ing.itemId] ?? 0;
                          const ok = have >= ing.count;
                          return (
                            <span
                              key={ing.itemId}
                              className={`font-mono-tabular ${ok ? 'text-[#a3b18a]' : 'text-[#e07a5f]'}`}
                            >
                              {ITEMS[ing.itemId].name} {have}/{ing.count}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!craftable}
                      onClick={() => onCraft(recipe)}
                      className={`min-h-[40px] shrink-0 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
                        craftable
                          ? 'bg-[#e09f3e] text-[#0c140e] hover:bg-[#f0b24f]'
                          : 'cursor-not-allowed border border-white/10 bg-white/5 text-[#6b786c]'
                      }`}
                    >
                      Craft
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
