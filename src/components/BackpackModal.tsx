import React, { useEffect, useMemo, useState } from 'react';
import {
  Droplets,
  Hammer,
  HeartPulse,
  Package,
  Sailboat,
  Share2,
  ShieldCheck,
  ShieldPlus,
  Utensils,
  X,
} from 'lucide-react';
import {
  CRAFT_RECIPES,
  CraftRecipe,
  ITEMS,
  ItemId,
  PlayerVitals,
} from '../shared/survivalTypes';
import { ItemIcon } from './ItemIcon';

type InventoryFilter = 'all' | 'food_meds' | 'tools' | 'resources';

const SLOT_COUNT = 20;

interface BackpackModalProps {
  inventory: Partial<Record<ItemId, number>>;
  protectedCounts: Partial<Record<ItemId, number>>;
  vitals: PlayerVitals;
  hotbarItems: Array<ItemId | null>;
  activeHotbarIndex: number;
  onClose: () => void;
  onUseOrConsume: (itemId: ItemId) => void;
  onAssignSlot: (itemId: ItemId, slotIndex: number) => void;
  onDropItem: (itemId: ItemId) => void;
  onCraft: (recipe: CraftRecipe) => void;
  onDeployBoat?: () => void;
}

function getStatSummary(itemId: ItemId): string[] {
  const def = ITEMS[itemId];
  const tags: string[] = [];
  if (def.hp) tags.push(`+${def.hp} HP`);
  if (def.hydration && def.hydration > 0) tags.push(`+${def.hydration} Water`);
  if (def.hungerProtein) tags.push(`+${def.hungerProtein} Protein`);
  if (def.hungerCarbs) tags.push(`+${def.hungerCarbs} Carbs`);
  if (def.energy) tags.push(`+${def.energy} Energy`);
  if (def.curesLaceration) tags.push('Stops Bleeding');
  if (def.curesPoison) tags.push('Cures Poison');
  if (def.poisonRisk) tags.push('Cook First!');
  return tags;
}

export const BackpackModal: React.FC<BackpackModalProps> = ({
  inventory,
  protectedCounts,
  vitals,
  hotbarItems,
  activeHotbarIndex,
  onClose,
  onUseOrConsume,
  onAssignSlot,
  onDropItem,
  onCraft,
  onDeployBoat,
}) => {
  const [filter, setFilter] = useState<InventoryFilter>('all');
  const [selectedItem, setSelectedItem] = useState<ItemId | null>(null);

  const allEntries = useMemo(
    () =>
      (Object.entries(inventory) as Array<[ItemId, number]>).filter(([, count]) => count > 0),
    [inventory],
  );

  const filteredEntries = useMemo(() => {
    return allEntries.filter(([itemId]) => {
      const cat = ITEMS[itemId].category;
      if (filter === 'food_meds') return cat === 'food' || cat === 'medicine';
      if (filter === 'tools') return cat === 'tool';
      if (filter === 'resources') return cat === 'resource';
      return true;
    });
  }, [allEntries, filter]);

  useEffect(() => {
    if (selectedItem && (inventory[selectedItem] ?? 0) > 0) return;
    setSelectedItem(filteredEntries[0]?.[0] ?? allEntries[0]?.[0] ?? null);
  }, [allEntries, filteredEntries, inventory, selectedItem]);

  const canCraft = (recipe: CraftRecipe): boolean =>
    recipe.ingredients.every((ing) => (inventory[ing.itemId] ?? 0) >= ing.count);

  const sortedRecipes = useMemo(() => {
    const list = [...CRAFT_RECIPES];
    list.sort((a, b) => Number(canCraft(b)) - Number(canCraft(a)));
    return list;
  }, [inventory]);

  const craftableCount = CRAFT_RECIPES.filter(canCraft).length;

  const bestFood: ItemId | null =
    (inventory.cooked_meat ?? 0) > 0
      ? 'cooked_meat'
      : (inventory.banana ?? 0) > 0
        ? 'banana'
        : (inventory.coconut ?? 0) > 0
          ? 'coconut'
          : null;

  const bestDrink: ItemId | null =
    (inventory.coconut_bidon ?? 0) > 0
      ? 'coconut_bidon'
      : (inventory.coconut ?? 0) > 0
        ? 'coconut'
        : null;

  const bestPoisonCure: ItemId | null =
    (inventory.herbal_brew ?? 0) > 0
      ? 'herbal_brew'
      : (inventory.charcoal ?? 0) > 0
        ? 'charcoal'
        : null;

  const slots: Array<[ItemId, number] | null> = Array.from({ length: SLOT_COUNT }, (_, idx) => {
    return filteredEntries[idx] ?? null;
  });

  const activeDef = selectedItem ? ITEMS[selectedItem] : null;
  const activeCount = selectedItem ? inventory[selectedItem] ?? 0 : 0;
  const activeProtected = selectedItem
    ? Math.min(activeCount, protectedCounts[selectedItem] ?? 0)
    : 0;
  const activeStats = selectedItem ? getStatSummary(selectedItem) : [];

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-2.5 sm:p-4">
      <div className="flex max-h-[93vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0d1611] text-[#eceae2] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 bg-[#111d16] px-4 py-3 sm:px-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#18291f] text-[#e09f3e]">
              <Package className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold tracking-tight">
                Backpack & Field Craft
              </h2>
              <p className="text-xs text-[#9aa89b]">
                {allEntries.length}/{SLOT_COUNT} slots used · Tap a slot to equip, use, or craft
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Backpack"
            className="flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl border border-white/15 bg-white/5 text-[#dad7cd] hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Quick Care Strip */}
        {(vitals.laceration > 0 ||
          vitals.poisoning > 0 ||
          vitals.hydration < 85 ||
          vitals.protein < 85 ||
          vitals.carbs < 85) && (
          <div className="flex flex-wrap items-center gap-2 border-b border-white/10 bg-[#121f17] px-4 py-2 sm:px-5">
            <span className="text-[11px] font-semibold text-[#9aa89b]">Quick Care:</span>

            {vitals.laceration > 0 && (inventory.leaf_bandage ?? 0) > 0 && (
              <button
                type="button"
                onClick={() => onUseOrConsume('leaf_bandage')}
                className="flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#d9483b] px-3 py-1 text-xs font-bold text-white hover:bg-[#e55a4e]"
              >
                <HeartPulse className="h-3.5 w-3.5" />
                <span>Bandage ({inventory.leaf_bandage})</span>
              </button>
            )}

            {vitals.poisoning > 0 && bestPoisonCure && (
              <button
                type="button"
                onClick={() => onUseOrConsume(bestPoisonCure)}
                className="flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#e09f3e] px-3 py-1 text-xs font-bold text-[#0c140e] hover:bg-[#f0b24f]"
              >
                <ShieldPlus className="h-3.5 w-3.5" />
                <span>Cure ({ITEMS[bestPoisonCure].name})</span>
              </button>
            )}

            {vitals.hydration < 88 && bestDrink && (
              <button
                type="button"
                onClick={() => onUseOrConsume(bestDrink)}
                className="flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#1c7ed6] px-3 py-1 text-xs font-bold text-white hover:bg-[#228be6]"
              >
                <Droplets className="h-3.5 w-3.5" />
                <span>Drink {ITEMS[bestDrink].name}</span>
              </button>
            )}

            {(vitals.protein < 88 || vitals.carbs < 88) && bestFood && (
              <button
                type="button"
                onClick={() => onUseOrConsume(bestFood)}
                className="flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#588157] px-3 py-1 text-xs font-bold text-white hover:bg-[#6a9968]"
              >
                <Utensils className="h-3.5 w-3.5" />
                <span>Eat {ITEMS[bestFood].name}</span>
              </button>
            )}
          </div>
        )}

        {/* Scrollable Content */}
        <div className="survival-scroll flex flex-1 flex-col gap-4 overflow-y-auto p-4 sm:p-5">
          {/* Top Split: Visual 20-Slot Grid + Selected Inspector */}
          <div className="grid gap-4 lg:grid-cols-12">
            {/* Left: Visual 20-Slot Inventory Grid */}
            <div className="lg:col-span-7">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 overflow-x-auto">
                  {(
                    [
                      { id: 'all', label: `All (${allEntries.length})` },
                      { id: 'food_meds', label: 'Food & Meds' },
                      { id: 'tools', label: 'Tools' },
                      { id: 'resources', label: 'Materials' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFilter(f.id)}
                      className={`min-h-[34px] shrink-0 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                        filter === f.id
                          ? 'bg-[#e09f3e] text-[#0c140e]'
                          : 'border border-white/10 bg-[#14221a] text-[#cad2c5] hover:bg-[#1b2e23]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
                {slots.map((entry, idx) => {
                  if (!entry) {
                    return (
                      <div
                        key={`empty_${idx}`}
                        className="flex h-[74px] items-center justify-center rounded-xl border border-dashed border-white/10 bg-[#0a120d]/75"
                      >
                        <span className="font-mono-tabular text-[10px] text-white/15">
                          {idx + 1}
                        </span>
                      </div>
                    );
                  }

                  const [itemId, count] = entry;
                  const def = ITEMS[itemId];
                  const isSelected = selectedItem === itemId;
                  const pinnedSlot = hotbarItems.indexOf(itemId);
                  const isActiveHand = pinnedSlot === activeHotbarIndex;
                  const protCount = Math.min(count, protectedCounts[itemId] ?? 0);

                  return (
                    <button
                      key={itemId}
                      type="button"
                      onClick={() => setSelectedItem(itemId)}
                      className={`relative flex h-[74px] flex-col items-center justify-between rounded-xl border p-2 transition-colors ${
                        isSelected
                          ? 'border-[#e09f3e] bg-[#213322]'
                          : isActiveHand
                            ? 'border-[#84a98c]/70 bg-[#17281b]'
                            : 'border-white/12 bg-[#132018] hover:border-white/25'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between text-[10px]">
                        {pinnedSlot > 0 ? (
                          <span className="font-mono-tabular rounded bg-[#e09f3e] px-1 font-bold text-[#0c140e]">
                            S{pinnedSlot + 1}
                          </span>
                        ) : (
                          <span />
                        )}
                        {protCount > 0 && (
                          <ShieldCheck
                            className="h-3.5 w-3.5 text-[#51cf66]"
                            aria-label="Keep on Death"
                          />
                        )}
                      </div>

                      <ItemIcon itemId={itemId} className="h-6 w-6" />

                      <div className="flex w-full items-center justify-between gap-1">
                        <span className="truncate text-[10px] font-medium text-[#dad7cd]">
                          {def.name.split(' ').pop()}
                        </span>
                        <span className="font-mono-tabular shrink-0 text-[11px] font-bold text-[#ffd166]">
                          ×{count}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right: Selected Item Inspector */}
            <div className="lg:col-span-5">
              {activeDef && selectedItem ? (
                <div className="flex h-full flex-col justify-between gap-3 rounded-2xl border border-white/15 bg-[#121e17] p-4">
                  <div>
                    <div className="flex items-start gap-3">
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-[#0b130e]">
                        <ItemIcon itemId={selectedItem} className="h-7 w-7" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="truncate font-display text-base font-bold text-white">
                            {activeDef.name}
                          </h3>
                          <span className="font-mono-tabular rounded bg-white/10 px-2 py-0.5 text-xs font-bold text-[#ffd166]">
                            ×{activeCount}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] capitalize text-[#8a998c]">
                          {activeDef.category}
                        </div>
                      </div>
                    </div>

                    <p className="mt-3 text-xs leading-relaxed text-[#cad2c5]">
                      {activeDef.description}
                    </p>

                    {activeStats.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {activeStats.map((s) => (
                          <span
                            key={s}
                            className="rounded-md border border-white/10 bg-[#0b130e] px-2 py-0.5 text-[11px] font-semibold text-[#a3b18a]"
                          >
                            {s}
                          </span>
                        ))}
                      </div>
                    )}

                    {activeProtected > 0 && (
                      <div className="mt-3 flex items-center gap-2 rounded-xl border border-[#51cf66]/40 bg-[#142c1c] px-3 py-2 text-xs text-[#b2f2bb]">
                        <ShieldCheck className="h-4 w-4 shrink-0 text-[#51cf66]" />
                        <span>
                          <strong>{activeProtected}× Keep on Death</strong> (Admin gift stays in
                          inventory if you die)
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="space-y-2.5 border-t border-white/10 pt-3">
                    {activeDef.equippable && (
                      <div>
                        <div className="mb-1.5 text-[11px] font-semibold text-[#9aa89b]">
                          Equip / Pin to Hotbar Slot
                        </div>
                        <div className="grid grid-cols-4 gap-1.5">
                          {[1, 2, 3, 4].map((slotIdx) => {
                            const pinned = hotbarItems[slotIdx] === selectedItem;
                            return (
                              <button
                                key={slotIdx}
                                type="button"
                                onClick={() => onAssignSlot(selectedItem, slotIdx)}
                                className={`font-mono-tabular flex h-10 items-center justify-center rounded-xl border text-xs font-bold transition-colors ${
                                  pinned
                                    ? 'border-[#e09f3e] bg-[#e09f3e] text-[#0c140e]'
                                    : 'border-white/15 bg-[#0c1510] text-[#dad7cd] hover:bg-white/10'
                                }`}
                              >
                                Slot {slotIdx + 1}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      {selectedItem === 'wooden_boat' && onDeployBoat && (
                        <button
                          type="button"
                          onClick={onDeployBoat}
                          className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#d4a373] px-3 text-xs font-bold text-[#0c140e] hover:bg-[#e5b88a]"
                        >
                          <Sailboat className="h-4 w-4" />
                          <span>Launch Canoe on Water</span>
                        </button>
                      )}

                      {activeDef.consumable && (
                        <button
                          type="button"
                          onClick={() => onUseOrConsume(selectedItem)}
                          className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#588157] px-3 text-xs font-bold text-white hover:bg-[#6a9968]"
                        >
                          {activeDef.category === 'medicine' ? (
                            <ShieldPlus className="h-4 w-4" />
                          ) : (
                            <Utensils className="h-4 w-4" />
                          )}
                          <span>
                            {activeDef.category === 'medicine' ? 'Apply Medicine' : 'Eat / Drink'}
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onDropItem(selectedItem)}
                        className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-semibold text-[#cad2c5] hover:bg-white/10"
                      >
                        <Share2 className="h-3.5 w-3.5" />
                        <span>Drop 1</span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex h-full min-h-[220px] items-center justify-center rounded-2xl border border-white/10 bg-[#121e17] p-5 text-center text-sm text-[#8a998c]">
                  Backpack empty. Gather fallen sticks, loose river stones, and medicinal herbs to
                  craft your first tools.
                </div>
              )}
            </div>
          </div>

          {/* Bottom Quick-Craft Bar */}
          <div className="rounded-2xl border border-white/12 bg-[#111d16] p-3.5 sm:p-4">
            <div className="mb-2.5 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#eceae2]">
                <Hammer className="h-4 w-4 text-[#e09f3e]" />
                <span>Quick Craft Bar ({craftableCount} Ready)</span>
              </div>
              <span className="text-[11px] text-[#9aa89b]">
                Tools & medical essentials craft directly from backpack
              </span>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {sortedRecipes.map((recipe) => {
                const out = ITEMS[recipe.output];
                const craftable = canCraft(recipe);
                return (
                  <div
                    key={recipe.id}
                    className={`flex items-center justify-between gap-2.5 rounded-xl border p-2.5 ${
                      craftable
                        ? 'border-[#588157]/75 bg-[#16281c]'
                        : 'border-white/10 bg-[#0d1611] opacity-75'
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#0a110d]">
                        <ItemIcon itemId={recipe.output} className="h-5 w-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-bold text-[#f1efe7]">{out.name}</div>
                        <div className="mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5 text-[10px]">
                          {recipe.ingredients.map((ing) => {
                            const have = inventory[ing.itemId] ?? 0;
                            const ok = have >= ing.count;
                            return (
                              <span
                                key={ing.itemId}
                                className={`font-mono-tabular ${ok ? 'text-[#8ce99a]' : 'text-[#e07a5f]'}`}
                              >
                                {ITEMS[ing.itemId].name.split(' ').pop()} {have}/{ing.count}
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!craftable}
                      onClick={() => onCraft(recipe)}
                      className={`min-h-[38px] shrink-0 rounded-lg px-3 text-xs font-bold transition-colors ${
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
