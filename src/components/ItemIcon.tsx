import React from 'react';
import {
  Apple,
  Axe,
  Bandage,
  Beef,
  CircleDot,
  Coffee,
  Droplets,
  Flame,
  Hand,
  Hammer,
  Leaf,
  Mountain,
  Sailboat,
  Sprout,
  Sword,
  TreePine,
  WandSparkles,
} from 'lucide-react';
import { ItemId } from '../shared/survivalTypes';

interface ItemIconProps {
  itemId: ItemId | null;
  className?: string;
}

const ITEM_COLOR: Record<ItemId, string> = {
  stick: '#c9965b',
  long_stick: '#d4a373',
  stone: '#adb5bd',
  palm_leaf: '#74c69d',
  fiber: '#95d5b2',
  herb_leaf: '#51cf66',
  resin: '#f59f00',
  coconut: '#82c91e',
  banana: '#ffd43b',
  raw_meat: '#e05252',
  cooked_meat: '#d97742',
  charcoal: '#868e96',
  stone_blade: '#ced4da',
  stone_axe: '#e09f3e',
  wooden_spear: '#f08c00',
  torch: '#ff922b',
  leaf_bandage: '#69db7c',
  coconut_bidon: '#4cc9f0',
  herbal_brew: '#94d82d',
  wooden_boat: '#d4a373',
};

export const ItemIcon: React.FC<ItemIconProps> = ({ itemId, className = 'h-4 w-4' }) => {
  if (!itemId) {
    return <Hand className={className} style={{ color: '#cad2c5' }} />;
  }

  const style = { color: ITEM_COLOR[itemId] ?? '#eceae2' };

  switch (itemId) {
    case 'stick':
    case 'long_stick':
      return <TreePine className={className} style={style} />;
    case 'stone':
      return <Mountain className={className} style={style} />;
    case 'palm_leaf':
    case 'herb_leaf':
      return <Leaf className={className} style={style} />;
    case 'fiber':
      return <Sprout className={className} style={style} />;
    case 'resin':
      return <Droplets className={className} style={style} />;
    case 'coconut':
      return <CircleDot className={className} style={style} />;
    case 'banana':
      return <Apple className={className} style={style} />;
    case 'raw_meat':
    case 'cooked_meat':
      return <Beef className={className} style={style} />;
    case 'charcoal':
      return <WandSparkles className={className} style={style} />;
    case 'stone_blade':
      return <Hammer className={className} style={style} />;
    case 'stone_axe':
      return <Axe className={className} style={style} />;
    case 'wooden_spear':
      return <Sword className={className} style={style} />;
    case 'torch':
      return <Flame className={className} style={style} />;
    case 'leaf_bandage':
      return <Bandage className={className} style={style} />;
    case 'coconut_bidon':
      return <Droplets className={className} style={style} />;
    case 'herbal_brew':
      return <Coffee className={className} style={style} />;
    case 'wooden_boat':
      return <Sailboat className={className} style={style} />;
    default:
      return <Hand className={className} style={style} />;
  }
};
