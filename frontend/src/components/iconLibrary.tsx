import React from 'react';

export type IconCategory =
  | 'village'
  | 'beasts'
  | 'arcane'
  | 'court';

export interface TokenIconDef {
  key: string;
  label: string;
  category: IconCategory;
  tags: string[];
  render: (strokeWidth: number) => React.ReactNode;
}

export const ICON_CATEGORIES: { id: IconCategory | 'all'; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'village', label: 'Village & Folk' },
  { id: 'beasts', label: 'Beasts & Moon' },
  { id: 'arcane', label: 'Arcane & Omens' },
  { id: 'court', label: 'Court & Arms' },
];

/**
 * Hand-crafted single-ink woodcut/engraved SVG glyphs designed for GrimCircle's
 * foxed parchment tokens. Every path uses currentColor so alignment ink colors
 * (Prussian blue, teal, burnt ochre, oxblood crimson, plum, antique gold) apply seamlessly.
 */
export const TOKEN_ICON_LIBRARY: TokenIconDef[] = [
  // ======================== VILLAGE & FOLK ========================
  {
    key: 'soap',
    label: 'Washbasin',
    category: 'village',
    tags: ['laundry', 'clean', 'bubbles', 'water', 'basin', 'tub'],
    render: (sw) => (
      <>
        <path d="M4 13h16l-1.5 6a2 2 0 0 1-2 1.5h-9a2 2 0 0 1-2-1.5L4 13Z" strokeWidth={sw} />
        <path d="M3 13h18" strokeWidth={sw} />
        <circle cx="9" cy="8.5" r="2" strokeWidth={sw} />
        <circle cx="14.5" cy="7" r="2.5" strokeWidth={sw} />
        <circle cx="17.5" cy="10.5" r="1.2" strokeWidth={sw} />
      </>
    ),
  },
  {
    key: 'book',
    label: 'Open Tome',
    category: 'village',
    tags: ['library', 'archive', 'scholar', 'pages', 'read', 'lore'],
    render: (sw) => (
      <>
        <path d="M2.5 6.5c2.5-1.2 6.5-1.2 9.5 1 3-2.2 7-2.2 9.5-1v12c-2.5-1.2-6.5-1.2-9.5 1-3-2.2-7-2.2-9.5-1v-12Z" strokeWidth={sw} />
        <path d="M12 7.5v12" strokeWidth={sw} />
        <path d="M5.5 10.5h3.5M5.5 13.5h3.5M15 10.5h3.5M15 13.5h3.5" strokeWidth={sw * 0.85} />
      </>
    ),
  },
  {
    key: 'magnifier',
    label: 'Searching Glass',
    category: 'village',
    tags: ['investigate', 'clue', 'inspect', 'detective', 'lens'],
    render: (sw) => (
      <>
        <circle cx="10.5" cy="10.5" r="6.5" strokeWidth={sw} />
        <path d="m15.5 15.5 5 5" strokeWidth={sw * 1.15} />
        <path d="M8 8.5a3.5 3.5 0 0 1 4.5-1" strokeWidth={sw * 0.85} />
      </>
    ),
  },
  {
    key: 'bread',
    label: 'Hearth Loaf',
    category: 'village',
    tags: ['baker', 'chef', 'kitchen', 'oven', 'food', 'pie'],
    render: (sw) => (
      <>
        <path d="M4 15c0-4.5 3.5-8 8-8s8 3.5 8 8c0 1.8-1.2 3-3 3H7c-1.8 0-3-1.2-3-3Z" strokeWidth={sw} />
        <path d="m8.5 9.5 2 3M12 8.5l2 3.5M15.5 10l1.5 2.5" strokeWidth={sw * 0.9} />
      </>
    ),
  },
  {
    key: 'shovel',
    label: 'Gravedigger Spade',
    category: 'village',
    tags: ['undertaker', 'grave', 'dig', 'burial', 'earth', 'spade'],
    render: (sw) => (
      <>
        <path d="M12 3v11" strokeWidth={sw} />
        <path d="M9.5 3h5a1.5 1.5 0 0 1 0 3h-5a1.5 1.5 0 0 1 0-3Z" strokeWidth={sw} />
        <path d="M7.5 14h9l-1 4.5a3.5 3.5 0 0 1-7 0L7.5 14Z" strokeWidth={sw} />
      </>
    ),
  },
  {
    key: 'lantern',
    label: 'Brass Lantern',
    category: 'village',
    tags: ['light', 'watch', 'night', 'lamp', 'beacon'],
    render: (sw) => (
      <>
        <path d="M9 4h6M10 4a2 2 0 0 1 4 0" strokeWidth={sw} />
        <path d="M7 7h10l-1 11H8L7 7Z" strokeWidth={sw} />
        <path d="M6 18h12M8 21h8" strokeWidth={sw} />
        <path d="M12 10c1.4 1.4 1.6 2.7.8 3.7a1.5 1.5 0 0 1-1.6 0c-.8-1-.6-2.3.8-3.7Z" strokeWidth={sw * 0.9} />
      </>
    ),
  },
  {
    key: 'torch',
    label: 'Village Torch',
    category: 'village',
    tags: ['mob', 'fire', 'town', 'patrol', 'flame'],
    render: (sw) => (
      <>
        <path d="M10 12h4l-1 9h-2l-1-9Z" strokeWidth={sw} />
        <path d="M8.5 12h7" strokeWidth={sw} />
        <path d="M12 3c2.5 2 3.5 4.2 2.8 6.4A3.1 3.1 0 0 1 12 11.5a3.1 3.1 0 0 1-2.8-2.1C8.5 7.2 9.5 5 12 3Z" strokeWidth={sw} />
      </>
    ),
  },
  {
    key: 'pitchfork',
    label: 'Iron Pitchfork',
    category: 'village',
    tags: ['farmer', 'villager', 'peasant', 'harvest', 'tines'],
    render: (sw) => (
      <>
        <path d="M12 3v18" strokeWidth={sw} />
        <path d="M7 3v5.5a5 5 0 0 0 10 0V3" strokeWidth={sw} />
      </>
    ),
  },
  {
    key: 'trowel',
    label: 'Mason Trowel',
    category: 'village',
    tags: ['builder', 'stone', 'guild', 'craft', 'wall'],
    render: (sw) => (
      <>
        <path d="M12 4 6 14h12L12 4Z" strokeWidth={sw} />
        <path d="M12 14v3l2 1.5V21h-4v-2.5L12 17" strokeWidth={sw} />
      </>
    ),
  },
  {
    key: 'bell',
    label: 'Town Bell',
    category: 'village',
    tags: ['crier', 'butler', 'alarm', 'chime', 'servant', 'toll'],
    render: (sw) => (
      <>
        <path d="M12 3v2" strokeWidth={sw} />
        <path d="M6.5 16.5h11l-1.5-2.5V10a4 4 0 0 0-8 0v4l-1.5 2.5Z" strokeWidth={sw} />
        <path d="M10 16.5a2 2 0 0 0 4 0" strokeWidth={sw} />
      </>
    ),
  },
  {
    key: 'mug',
    label: 'Tavern Tankard',
    category: 'village',
    tags: ['drunk', 'innkeeper', 'ale', 'drink', 'tavern', 'foam'],
    render: (sw) => (
      <>
        <path d="M5.5 8h9v11a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 19V8Z" strokeWidth={sw} />
        <path d="M14.5 10h2.5a2 2 0 0 1 2 2v2.5a2 2 0 0 1-2 2h-2.5" strokeWidth={sw} />
        <path d="M5.5 8a2.5 2.5 0 0 1 2-3c.6-1 2.2-1.5 3.5-.7 1.4-.6 3.2.2 3.5 1.7a2 2 0 0 1 0 2" strokeWidth={sw} />
      </>
    ),
  },
  {
    key: 'cup',
    label: 'Sacred Chalice',
    category: 'village',
    tags: ['monk', 'goblet', 'wine', 'blessing', 'cup', 'toast'],
    render: (sw) => (
      <>
        <path d="M7 4h10v4a5 5 0 0 1-10 0V4Z" strokeWidth={sw} />
        <path d="M12 13v6M8 19h8" strokeWidth={sw} />
        <path d="M12 6.5v3M10.5 8h3" strokeWidth={sw * 0.85} />
      </>
    ),
  },
  {
    key: 'candle',
    label: 'Tallow Candle',
    category: 'village',
    tags: ['vigil', 'wax', 'prayer', 'night', 'study'],
    render: (sw) => (
      <>
        <rect x="8.5" y="10.5" width="7" height="10" rx="1" strokeWidth={sw} />
        <path d="M12 3.5c1.5 1.5 2 3 1.4 4.2a1.7 1.7 0 0 1-2.8 0C10 6.5 10.5 5 12 3.5Z" strokeWidth={sw} />
        <path d="M6.5 20.5h11" strokeWidth={sw} />
      </>
    ),
  },
  {
    key: 'scroll',
    label: 'Sealed Scroll',
    category: 'village',
    tags: ['decree', 'letter', 'parchment', 'will', 'contract'],
    render: (sw) => (
      <>
        <path d="M6.5 5h11a2 2 0 0 1 0 4h-1v10a2 2 0 0 1-2 2H6.5a2 2 0 0 1 0-4H7V7a2 2 0 0 1-.5-2Z" strokeWidth={sw} />
        <path d="M9.5 11h4M9.5 14h4" strokeWidth={sw * 0.85} />
      </>
    ),
  },
  {
    key: 'quill',
    label: 'Ink Quill',
    category: 'village',
    tags: ['scribe', 'writer', 'journal', 'chronicle', 'feather'],
    render: (sw) => (
      <>
        <path d="M19.5 4.5C14 5 8.5 9.5 7 15.5l-2.5 4 4-2.5c6-1.5 10.5-7 11-12.5Z" strokeWidth={sw} />
        <path d="M7 15.5 15 8" strokeWidth={sw * 0.85} />
      </>
    ),
  },
  {
    key: 'spectacles',
    label: 'Scholar Spectacles',
    category: 'village',
    tags: ['glasses', 'spy', 'reader', 'observer', 'vision'],
    render: (sw) => (
      <>
        <circle cx="7" cy="14" r="3.5" strokeWidth={sw} />
        <circle cx="17" cy="14" r="3.5" strokeWidth={sw} />
        <path d="M10.5 14c.8-1 2.2-1 3 0" strokeWidth={sw} />
        <path d="M3.5 13 6 7.5M20.5 13 18 7.5" strokeWidth={sw * 0.9} />
      </>
    ),
  },
  {
    key: 'needle',
    label: 'Seamstress Needle',
    category: 'village',
    tags: ['tailor', 'thread', 'stitch', 'craft', 'pair'],
    render: (sw) => (
      <>
        <path d="M18.5 4.5 5.5 19.5" strokeWidth={sw} />
        <ellipse cx="17.2" cy="6" rx="1.2" ry="2" transform="rotate(42 17.2 6)" strokeWidth={sw * 0.85} />
        <path d="M16 7c-4-2-9 0-7 4s5 3 2 7" strokeWidth={sw * 0.85} />
      </>
    ),
  },
  {
    key: 'oak',
    label: 'Oak Leaf',
    category: 'village',
    tags: ['druid', 'herbalist', 'forest', 'nature', 'wood'],
    render: (sw) => (
      <>
        <path d="M12 20V8" strokeWidth={sw} />
        <path d="M12 4c2.5 1 4 2.8 3.2 4.5 1.8.8 2.3 3 .5 4.5 1.2 1.8-.3 4-3.7 4s-4.9-2.2-3.7-4c-1.8-1.5-1.3-3.7.5-4.5C8 6.8 9.5 5 12 4Z" strokeWidth={sw} />
      </>
    ),
  },
  {
    key: 'wheat',
    label: 'Harvest Sheaf',
    category: 'village',
    tags: ['miller', 'grain', 'field', 'village', 'autumn'],
    render: (sw) => (
      <>
        <path d="M12 4v16" strokeWidth={sw} />
        <path d="M12 7c-2.5-.5-4-2-4-3.5 2 0 3.5 1.2 4 3.5ZM12 7c2.5-.5 4-2 4-3.5-2 0-3.5 1.2-4 3.5Z" strokeWidth={sw * 0.85} />
        <path d="M12 12c-2.8-.5-4.5-2-4.5-3.5 2.2 0 3.8 1.2 4.5 3.5ZM12 12c2.8-.5 4.5-2 4.5-3.5-2.2 0-3.8 1.2-4.5 3.5Z" strokeWidth={sw * 0.85} />
        <path d="M9 17h6" strokeWidth={sw} />
      </>
    ),
  },
  {
    key: 'music',
    label: 'Minstrel Lute',
    category: 'village',
    tags: ['bard', 'song', 'harp', 'melody', 'minstrel'],
    render: (sw) => (
      <>
        <path d="M15.5 4.5 19.5 8.5 13 15" strokeWidth={sw} />
        <path d="M13 11.5a5 5 0 1 0 0 7 5 5 0 0 0 0-7Z" strokeWidth={sw} />
        <circle cx="9.8" cy="14.8" r="1.3" strokeWidth={sw * 0.85} />
      </>
    ),
  },
  {
    key: 'rose',
    label: 'Briar Rose',
    category: 'village',
    tags: ['scarlet', 'flower', 'thorn', 'romance', 'bloom'],
    render: (sw) => (
      <>
        <path d="M12 13v8" strokeWidth={sw} />
        <path d="M12 17c-2.5 0-4-1.2-4-2.5 2 0 3.2.8 4 2.5Z" strokeWidth={sw * 0.85} />
        <path d="M12 4c2.8 0 4.8 2 4.8 4.8 0 2.5-2 4.2-4.8 4.2s-4.8-1.7-4.8-4.2C7.2 6 9.2 4 12 4Z" strokeWidth={sw} />
        <path d="M12 6.5c1.3 0 2.2.8 2.2 2s-.9 2-2.2 2-2-.8-1.7-1.9c.2-.9 1.2-1.2 1.7-.7" strokeWidth={sw * 0.85} />
      </>
    ),
  },
  {
    key: 'leaf',
    label: 'Nightshade Leaf',
    category: 'village',
    tags: ['herb', 'botany', 'toxin', 'forest', 'plant'],
    render: (sw) => (
      <>
        <path d="M5 19C6 10.5 11.5 5 19.5 4.5 19 12.5 13.5 18 5 19Z" strokeWidth={sw} />
        <path d="M5 19 14.5 9.5" strokeWidth={sw * 0.85} />
      </>
    ),
  },

  // ======================== BEASTS & MOON ========================
  {
    key: 'wolf',
    label: 'Howling Wolf',
    category: 'beasts',
    tags: ['pack', 'beast', 'alpha', 'night', 'predator', 'hunt'],
    render: (sw) => (
      <>
        <path d="M5 9 7 4l3.5 3h3L17 4l2 5-1.5 5.5L12 20l-5.5-5.5L5 9Z" strokeWidth={sw} />
        <path d="M9 11.5h1.2M13.8 11.5H15" strokeWidth={sw * 1.1} />
        <path d="M10.5 15.5 12 17l1.5-1.5" strokeWidth={sw * 0.9} />
      </>
    ),
  },
  {
    key: 'fangs',
    label: 'Predator Fangs',
    category: 'beasts',
    tags: ['bite', 'teeth', 'vampire', 'beast', 'blood', 'fiend'],
    render: (sw) => (
      <>
        <path d="M4 9c2.5-2.5 13.5-2.5 16 0" strokeWidth={sw} />
        <path d="M6.5 8.5 8.2 16l2-7.2M13.8 8.8l2 7.2 1.7-7.5" strokeWidth={sw} />
        <path d="M10.5 8.5 12 12l1.5-3.5" strokeWidth={sw * 0.85} />
      </>
    ),
  },
  {
    key: 'claw',
    label: 'Claw Marks',
    category: 'beasts',
    tags: ['slash', 'scratch', 'beast', 'maul', 'scar'],
    render: (sw) => (
      <>
        <path d="M5 6c3.5 2.5 7 6.5 9.5 12" strokeWidth={sw * 1.1} />
        <path d="M9.5 4.5c3.5 2.8 6.5 6.8 8.8 12.2" strokeWidth={sw * 1.1} />
        <path d="M14.5 5c2.2 2.2 4 5.2 5.2 9" strokeWidth={sw * 1.05} />
      </>
    ),
  },
  {
    key: 'paw',
    label: 'Beast Track',
    category: 'beasts',
    tags: ['track', 'spoor', 'hunt', 'trail', 'hound', 'pack'],
    render: (sw) => (
      <>
        <path d="M12 12.5c-2.6 0-4.5 2-4.5 4.2 0 1.5 1.2 2.3 2.5 2.3 1 0 1.4-.5 2-.5s1 .5 2 .5c1.3 0 2.5-.8 2.5-2.3 0-2.2-1.9-4.2-4.5-4.2Z" strokeWidth={sw} />
        <circle cx="6.5" cy="10.5" r="1.5" strokeWidth={sw * 0.9} />
        <circle cx="10" cy="7.5" r="1.6" strokeWidth={sw * 0.9} />
        <circle cx="14" cy="7.5" r="1.6" strokeWidth={sw * 0.9} />
        <circle cx="17.5" cy="10.5" r="1.5" strokeWidth={sw * 0.9} />
      </>
    ),
  },
  {
    key: 'moon',
    label: 'Crescent Moon',
    category: 'beasts',
    tags: ['night', 'lunar', 'sleep', 'dusk', 'lunatic'],
    render: (sw) => (
      <path d="M18 14.8A7.5 7.5 0 0 1 9.2 6a7.5 7.5 0 1 0 8.8 8.8Z" strokeWidth={sw} />
    ),
  },
  {
    key: 'full_moon',
    label: 'Full Moon',
    category: 'beasts',
    tags: ['blood moon', 'lunar', 'howl', 'tide', 'midnight'],
    render: (sw) => (
      <>
        <circle cx="12" cy="12" r="8" strokeWidth={sw} />
        <circle cx="9.5" cy="9.5" r="1.5" strokeWidth={sw * 0.85} />
        <circle cx="15" cy="13.5" r="2" strokeWidth={sw * 0.85} />
        <circle cx="10" cy="15" r="1" strokeWidth={sw * 0.85} />
      </>
    ),
  },
  {
    key: 'raven',
    label: 'Black Raven',
    category: 'beasts',
    tags: ['crow', 'corvid', 'messenger', 'omen', 'keeper'],
    render: (sw) => (
      <>
        <path d="M18 6.5c-1.5-1.5-4-1.2-5.2.5L6.5 14l-2.5 2.5h5.5l4.5-3.5c2.2-1.8 3-4.2 2.5-6l2.5-.5-1 0Z" strokeWidth={sw} />
        <path d="M10.5 16.5V20M13 15.5V20M9 20h5.5" strokeWidth={sw * 0.9} />
      </>
    ),
  },
  {
    key: 'owl',
    label: 'Night Owl',
    category: 'beasts',
    tags: ['watcher', 'wisdom', 'nocturnal', 'vigil'],
    render: (sw) => (
      <>
        <path d="M6.5 5 9 7.5h6L17.5 5v6.5c0 4.5-2.5 7.5-5.5 8.5-3-1-5.5-4-5.5-8.5V5Z" strokeWidth={sw} />
        <circle cx="9.5" cy="10.5" r="1.4" strokeWidth={sw * 0.9} />
        <circle cx="14.5" cy="10.5" r="1.4" strokeWidth={sw * 0.9} />
        <path d="m11 13 1 1.5 1-1.5" strokeWidth={sw * 0.9} />
      </>
    ),
  },
  {
    key: 'serpent',
    label: 'Coiled Serpent',
    category: 'beasts',
    tags: ['snake', 'charmer', 'venom', 'deception', 'viper'],
    render: (sw) => (
      <>
        <path d="M15.5 5.5c2 0 3 1.2 3 2.5 0 2-2.5 2.5-6.5 2.5S5.5 11.5 5.5 14s2.5 3 6.5 3 5.5 1.2 5.5 2.5" strokeWidth={sw} />
        <path d="M15.5 5.5c-1.5 0-2.5 1-2.5 2M18.5 6.5 20.5 5.5M18.5 7.5l2 .8" strokeWidth={sw * 0.85} />
      </>
    ),
  },
  {
    key: 'spider',
    label: 'Widow Spider',
    category: 'beasts',
    tags: ['web', 'trap', 'spinner', 'widow', 'lurk'],
    render: (sw) => (
      <>
        <circle cx="12" cy="9" r="2.2" strokeWidth={sw} />
        <ellipse cx="12" cy="15" rx="3.2" ry="4" strokeWidth={sw} />
        <path d="M9.8 9.5 5 6.5M9.5 11.5 4.5 11.5M9.5 14 5 16.5M14.2 9.5 19 6.5M14.5 11.5h5M14.5 14 19 16.5" strokeWidth={sw * 0.85} />
      </>
    ),
  },
  {
    key: 'bat',
    label: 'Dusk Bat',
    category: 'beasts',
    tags: ['vampire', 'wing', 'shadow', 'cave', 'night'],
    render: (sw) => (
      <>
        <path d="M3 9c2.5 0 4.5 1 6 3l1-3.5 2 2 2-2 1 3.5c1.5-2 3.5-3 6-3-1.2 3.2-2.5 5.5-5 6.5-1.5-1-2.8-1-4 1-1.2-2-2.5-2-4-1-2.5-1-3.8-3.3-5-6.5Z" strokeWidth={sw} />
      </>
    ),
  },
  {
    key: 'stag',
    label: 'Antlered Stag',
    category: 'beasts',
    tags: ['forest', 'noble', 'warden', 'hunter', 'wild'],
    render: (sw) => (
      <>
        <path d="M9 12.5 12 20l3-7.5-3-1.5-3 1.5Z" strokeWidth={sw} />
        <path d="M10 11.5C7 10 5 7.5 5 4.5M7 9.2 4 8M8 7.5 8 4.5" strokeWidth={sw * 0.9} />
        <path d="M14 11.5c3-1.5 5-4 5-7M17 9.2l3-1.2M16 7.5V4.5" strokeWidth={sw * 0.9} />
      </>
    ),
  },
  {
    key: 'moth',
    label: 'Lantern Moth',
    category: 'beasts',
    tags: ['dusk', 'wing', 'omen', 'flutter', 'secret'],
    render: (sw) => (
      <>
        <path d="M12 6v12" strokeWidth={sw} />
        <path d="M12 9C9 5.5 4 6 4 10c0 2.5 2.5 3.5 5 3.2-2 1-2.5 3.5-.5 4.8 1.5 1 3-.5 3.5-2.5" strokeWidth={sw} />
        <path d="M12 9c3-3.5 8-3 8 1 0 2.5-2.5 3.5-5 3.2 2 1 2.5 3.5.5 4.8-1.5 1-3-.5-3.5-2.5" strokeWidth={sw} />
      </>
    ),
  },
  {
    key: 'bird',
    label: 'Herald Dove',
    category: 'beasts',
    tags: ['peace', 'messenger', 'wing', 'flight', 'innocent'],
    render: (sw) => (
      <>
        <path d="M4.5 14.5c2.5-4.5 7-7 12.5-7l2.5-1.5-1 3c-.5 5.5-5 9.5-11 9.5l-3 1 1.5-3.5c-1-.3-1.5-.9-1.5-1.5Z" strokeWidth={sw} />
        <path d="M9.5 13c2.5-.5 4.5-2 6-4" strokeWidth={sw * 0.85} />
      </>
    ),
  },
  {
    key: 'feather',
    label: 'Plume Feather',
    category: 'beasts',
    tags: ['flight', 'light', 'wind', 'grace', 'messenger'],
    render: (sw) => (
      <>
        <path d="M19 4.5c-5.5.5-11 5.5-12.5 12L5 20l3.5-1.5c6.5-1.5 11.5-7 10.5-14Z" strokeWidth={sw} />
        <path d="M6.5 16.5 16 7M10 13h4.5M12.5 10.5H16" strokeWidth={sw * 0.85} />
      </>
    ),
  },

  // ======================== ARCANE & OMENS ========================
  {
    key: 'crystal_orb',
    label: 'Crystal Orb',
    category: 'arcane',
    tags: ['seer', 'fortune', 'divination', 'oracle', 'vision', 'prophecy'],
    render: (sw) => (
      <>
        <circle cx="12" cy="10.5" r="6.5" strokeWidth={sw} />
        <path d="M7.5 19.5h9l-1.5-3h-6l-1.5 3Z" strokeWidth={sw} />
        <path d="M9.5 8a3 3 0 0 1 3.5-1" strokeWidth={sw * 0.85} />
      </>
    ),
  },
  {
    key: 'eye',
    label: 'All-Seeing Eye',
    category: 'arcane',
    tags: ['seer', 'sight', 'truth', 'reveal', 'watch', 'spy'],
    render: (sw) => (
      <>
        <path d="M2.5 12s3.8-6 9.5-6 9.5 6 9.5 6-3.8 6-9.5 6-9.5-6-9.5-6Z" strokeWidth={sw} />
        <circle cx="12" cy="12" r="2.8" strokeWidth={sw} />
      </>
    ),
  },
  {
    key: 'cauldron',
    label: 'Witch Cauldron',
    category: 'arcane',
    tags: ['brew', 'witch', 'hex', 'potion', 'curse', 'magic'],
    render: (sw) => (
      <>
        <path d="M5 10h14a6.5 6.5 0 0 1-14 0Z" strokeWidth={sw} />
        <path d="M4 10h16M8 17.5 6.5 20.5M16 17.5l1.5 3" strokeWidth={sw} />
        <path d="M9.5 7c0-1.2 1-1.5 1-2.8M13.5 7c0-1.5 1.2-1.8 1.2-3.2" strokeWidth={sw * 0.85} />
      </>
    ),
  },
  {
    key: 'vial',
    label: 'Poison Vial',
    category: 'arcane',
    tags: ['poison', 'toxin', 'venom', 'elixir', 'bottle', 'droplet'],
    render: (sw) => (
      <>
        <path d="M10 3.5h4M10.5 3.5v4l-3.8 7a3.2 3.2 0 0 0 2.8 4.8h5a3.2 3.2 0 0 0 2.8-4.8l-3.8-7v-4" strokeWidth={sw} />
        <path d="M7.8 14h8.4" strokeWidth={sw * 0.85} />
      </>
    ),
  },
  {
    key: 'flask',
    label: 'Alchemist Flask',
    category: 'arcane',
    tags: ['alchemy', 'potion', 'cure', 'healer', 'elixir'],
    render: (sw) => (
      <>
        <path d="M10 3h4M11 3v4.5a5.5 5.5 0 1 0 2 0V3" strokeWidth={sw} />
        <path d="M7.5 14c1.5 1 3-1 4.5 0s3-1 4.5 0" strokeWidth={sw * 0.85} />
      </>
    ),
  },
  {
    key: 'hourglass',
    label: 'Hourglass',
    category: 'arcane',
    tags: ['time', 'countdown', 'sand', 'doom', 'patience'],
    render: (sw) => (
      <>
        <path d="M6.5 3.5h11M6.5 20.5h11" strokeWidth={sw} />
        <path d="M7.5 3.5c0 4.5 4.5 6.5 4.5 8.5s-4.5 4-4.5 8.5M16.5 3.5c0 4.5-4.5 6.5-4.5 8.5s4.5 4 4.5 8.5" strokeWidth={sw} />
      </>
    ),
  },
  {
    key: 'mirror',
    label: 'Hand Mirror',
    category: 'arcane',
    tags: ['reflection', 'twin', 'illusion', 'doppleganger', 'vanity'],
    render: (sw) => (
      <>
        <ellipse cx="12" cy="9.5" rx="5.2" ry="6.2" strokeWidth={sw} />
        <path d="M12 15.7v5.3M10 19h4" strokeWidth={sw} />
        <path d="M9.5 7.5 13 6M9.5 10.5 14 8.5" strokeWidth={sw * 0.8} />
      </>
    ),
  },
  {
    key: 'gravestone',
    label: 'Headstone',
    category: 'arcane',
    tags: ['dead', 'ghost', 'cemetery', 'spirit', 'tomb'],
    render: (sw) => (
      <>
        <path d="M6.5 20v-9.5a5.5 5.5 0 0 1 11 0V20" strokeWidth={sw} />
        <path d="M4.5 20h15M12 8.5v5M10 10.5h4" strokeWidth={sw} />
      </>
    ),
  },
  {
    key: 'skull',
    label: 'Grim Skull',
    category: 'arcane',
    tags: ['death', 'reaper', 'curse', 'fiend', 'doom', 'undead'],
    render: (sw) => (
      <>
        <path d="M6 12a6 6 0 1 1 12 0c0 2.2-1 3.8-2.2 4.8V19a1 1 0 0 1-1 1H9.2a1 1 0 0 1-1-1v-2.2C7 15.8 6 14.2 6 12Z" strokeWidth={sw} />
        <circle cx="9.6" cy="12" r="1.2" strokeWidth={sw * 0.9} />
        <circle cx="14.4" cy="12" r="1.2" strokeWidth={sw * 0.9} />
        <path d="M10.5 17.5V20M13.5 17.5V20" strokeWidth={sw * 0.85} />
      </>
    ),
  },
  {
    key: 'horns',
    label: 'Fiend Horns',
    category: 'arcane',
    tags: ['demon', 'imp', 'devil', 'pitchfork', 'evil', 'fiend'],
    render: (sw) => (
      <>
        <path d="M5 5c0 4.5 2.2 7 7 7s7-2.5 7-7" strokeWidth={sw} />
        <path d="M8.5 11.5 12 19l3.5-7.5" strokeWidth={sw} />
        <path d="M10 14.5h4" strokeWidth={sw * 0.85} />
      </>
    ),
  },
  {
    key: 'halo',
    label: 'Saintly Halo',
    category: 'arcane',
    tags: ['saint', 'virgin', 'pure', 'holy', 'blessed', 'angel'],
    render: (sw) => (
      <>
        <ellipse cx="12" cy="7.5" rx="6.5" ry="2.5" strokeWidth={sw} />
        <path d="M12 12v8M8.5 15.5h7" strokeWidth={sw} />
      </>
    ),
  },
  {
    key: 'sun',
    label: 'Radiant Sun',
    category: 'arcane',
    tags: ['dawn', 'day', 'light', 'truth', 'solar'],
    render: (sw) => (
      <>
        <circle cx="12" cy="12" r="4.2" strokeWidth={sw} />
        <path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M18.4 5.6l-1.8 1.8M7.4 16.6l-1.8 1.8" strokeWidth={sw * 0.95} />
      </>
    ),
  },
  {
    key: 'eclipse',
    label: 'Dark Eclipse',
    category: 'arcane',
    tags: ['omen', 'shadow', 'sun', 'moon', 'dusk', 'doom'],
    render: (sw) => (
      <>
        <circle cx="12" cy="12" r="6.5" strokeWidth={sw} />
        <path d="M14.5 6.2a6 6 0 0 0 0 11.6" strokeWidth={sw} />
        <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2" strokeWidth={sw * 0.85} />
      </>
    ),
  },
  {
    key: 'star',
    label: 'North Star',
    category: 'arcane',
    tags: ['astronomy', 'fate', 'celestial', 'wish', 'omen'],
    render: (sw) => (
      <path d="M12 3 14.3 9.7 21 12l-6.7 2.3L12 21l-2.3-6.7L3 12l6.7-2.3L12 3Z" strokeWidth={sw} />
    ),
  },
  {
    key: 'flame',
    label: 'Hearth Flame',
    category: 'arcane',
    tags: ['fire', 'pyre', 'burn', 'ember', 'inferno'],
    render: (sw) => (
      <>
        <path d="M12 3.5c3.5 3 5.5 6 5.5 9.5a5.5 5.5 0 1 1-11 0c0-2 1-4.2 2.5-6 .2 1.8 1 2.8 2 3.2-.5-2.5 0-4.8 1-6.7Z" strokeWidth={sw} />
      </>
    ),
  },
  {
    key: 'bolt',
    label: 'Storm Bolt',
    category: 'arcane',
    tags: ['lightning', 'thunder', 'smite', 'tempest', 'wrath'],
    render: (sw) => (
      <path d="M13.5 3 6 13h5.5L10 21l8-10.5h-5.5L13.5 3Z" strokeWidth={sw} />
    ),
  },
  {
    key: 'drop',
    label: 'Crimson Drop',
    category: 'arcane',
    tags: ['blood', 'tear', 'rain', 'oath', 'elixir'],
    render: (sw) => (
      <path d="M12 3.5C8.5 8 6.5 11.2 6.5 14.2a5.5 5.5 0 0 0 11 0c0-3-2-6.2-5.5-10.7Z" strokeWidth={sw} />
    ),
  },
  {
    key: 'spiral',
    label: 'Madness Spiral',
    category: 'arcane',
    tags: ['hypnosis', 'chaos', 'dream', 'whirl', 'trance'],
    render: (sw) => (
      <path d="M12 12a1.5 1.5 0 1 1 1.5-1.5c0 2-1.8 3.5-3.8 3.5-2.6 0-4.5-2.2-4.5-4.8 0-3.3 2.8-5.7 6.3-5.7 4.2 0 7.2 3.4 7.2 7.5 0 4.8-3.8 8.5-8.7 8.5" strokeWidth={sw} />
    ),
  },
  {
    key: 'tarot',
    label: 'Arcane Card',
    category: 'arcane',
    tags: ['fortune', 'fate', 'draw', 'deck', 'oracle'],
    render: (sw) => (
      <>
        <rect x="6" y="3.5" width="12" height="17" rx="1.5" strokeWidth={sw} />
        <path d="M12 7.5 13.5 11 17 12l-3.5 1L12 16.5 10.5 13 7 12l3.5-1L12 7.5Z" strokeWidth={sw * 0.85} />
      </>
    ),
  },
  {
    key: 'cloak',
    label: 'Shrouded Hood',
    category: 'arcane',
    tags: ['recluse', 'outcast', 'ghost', 'phantom', 'stranger', 'hood'],
    render: (sw) => (
      <>
        <path d="M12 4c-3.5 0-6 2.8-6 7.5L4.5 20h15L18 11.5C18 6.8 15.5 4 12 4Z" strokeWidth={sw} />
        <path d="M9.5 10.5c0-1.6 1.1-3 2.5-3s2.5 1.4 2.5 3-1.1 3-2.5 3-2.5-1.4-2.5-3Z" strokeWidth={sw * 0.9} />
      </>
    ),
  },

  // ======================== COURT, ARMS & CRAFT ========================
  {
    key: 'crown',
    label: 'Sovereign Crown',
    category: 'court',
    tags: ['mayor', 'king', 'queen', 'noble', 'ruler', 'royalty'],
    render: (sw) => (
      <>
        <path d="M4 17.5 5.5 8l4.2 4L12 6l2.3 6 4.2-4L20 17.5H4Z" strokeWidth={sw} />
        <path d="M5 20h14" strokeWidth={sw} />
      </>
    ),
  },
  {
    key: 'tophat',
    label: 'Magnate Top Hat',
    category: 'court',
    tags: ['magnate', 'gentleman', 'aristocrat', 'noble', 'wealth'],
    render: (sw) => (
      <>
        <path d="M7 16V6.5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1V16" strokeWidth={sw} />
        <path d="M4 16.5c2.5 1 13.5 1 16 0" strokeWidth={sw} />
        <path d="M7 13h10" strokeWidth={sw * 0.9} />
      </>
    ),
  },
  {
    key: 'mask',
    label: 'Masquerade Mask',
    category: 'court',
    tags: ['spy', 'actor', 'disguise', 'deceiver', 'theater', 'bluff'],
    render: (sw) => (
      <>
        <path d="M3.5 9.5c2.5-2 6-2 8.5 0 2.5-2 6-2 8.5 0-.4 4.2-3 7-5.8 7-1.4 0-2.2-.8-2.7-1.8-.5 1-1.3 1.8-2.7 1.8-2.8 0-5.4-2.8-5.8-7Z" strokeWidth={sw} />
        <path d="M7 11.8c.8-.5 1.8-.5 2.5 0M14.5 11.8c.8-.5 1.8-.5 2.5 0" strokeWidth={sw * 0.9} />
      </>
    ),
  },
  {
    key: 'dagger',
    label: 'Ritual Dagger',
    category: 'court',
    tags: ['assassin', 'blade', 'knife', 'murder', 'stab'],
    render: (sw) => (
      <>
        <path d="M18.5 4.5 10 13l1.5 1.5L20 6l-1.5-1.5Z" strokeWidth={sw} />
        <path d="M7.5 11.5 13 17M8.5 15.5 5 19" strokeWidth={sw} />
      </>
    ),
  },
  {
    key: 'axe',
    label: 'Executioner Axe',
    category: 'court',
    tags: ['execution', 'headsman', 'gallows', 'cleaver', 'justice'],
    render: (sw) => (
      <>
        <path d="M12 4v16.5" strokeWidth={sw} />
        <path d="M12 6c2.8 0 5.5-1 7-2.5.8 3.2.8 6.8 0 10-1.5-1.5-4.2-2.5-7-2.5" strokeWidth={sw} />
        <path d="M12 6C9.5 6 7.5 5.2 6 4c-.6 2.5-.6 5.5 0 8 1.5-1.2 3.5-2 6-2" strokeWidth={sw * 0.9} />
      </>
    ),
  },
  {
    key: 'crossbow',
    label: 'Hunter Crossbow',
    category: 'court',
    tags: ['slayer', 'hunter', 'shot', 'bolt', 'marksman', 'ranged'],
    render: (sw) => (
      <>
        <path d="M12 4v16" strokeWidth={sw} />
        <path d="M5 10c2-3.5 12-3.5 14 0" strokeWidth={sw} />
        <path d="M5 10l7 3.5L19 10" strokeWidth={sw * 0.85} />
        <path d="M9.5 20h5" strokeWidth={sw} />
      </>
    ),
  },
  {
    key: 'bow_heart',
    label: 'Lover Arrow',
    category: 'court',
    tags: ['cupid', 'lovers', 'heart', 'romance', 'bond', 'pair'],
    render: (sw) => (
      <>
        <path d="M12 19s-6-3.8-6-8.2a3.5 3.5 0 0 1 6-2.4 3.5 3.5 0 0 1 6 2.4c0 4.4-6 8.2-6 8.2Z" strokeWidth={sw} />
        <path d="m4.5 19.5 15-15M16 4.5h3.5V8" strokeWidth={sw * 0.9} />
      </>
    ),
  },
  {
    key: 'shield',
    label: 'Warden Shield',
    category: 'court',
    tags: ['bodyguard', 'protector', 'soldier', 'guard', 'defense'],
    render: (sw) => (
      <>
        <path d="M12 3.5 5.5 6.2v5.6c0 4.2 2.8 7.5 6.5 8.7 3.7-1.2 6.5-4.5 6.5-8.7V6.2L12 3.5Z" strokeWidth={sw} />
        <path d="M12 7v9M8.5 10.5h7" strokeWidth={sw * 0.85} />
      </>
    ),
  },
  {
    key: 'tower',
    label: 'Watchtower',
    category: 'court',
    tags: ['castle', 'fortress', 'soldier', 'rook', 'bastion', 'guard'],
    render: (sw) => (
      <>
        <path d="M6.5 4.5h2.5v2.5h2V4.5h2v2.5h2V4.5h2.5v5l-1.5 1.5v8.5H8V11L6.5 9.5v-5Z" strokeWidth={sw} />
        <path d="M5 19.5h14M10.5 19.5V15a1.5 1.5 0 0 1 3 0v4.5" strokeWidth={sw * 0.9} />
      </>
    ),
  },
  {
    key: 'swords',
    label: 'Crossed Blades',
    category: 'court',
    tags: ['duel', 'knight', 'fighter', 'battle', 'war'],
    render: (sw) => (
      <>
        <path d="M5 5l14 14M19 5 5 19" strokeWidth={sw} />
        <path d="M5 14.5 9.5 19M19 14.5 14.5 19" strokeWidth={sw * 0.9} />
      </>
    ),
  },
  {
    key: 'fist',
    label: 'Iron Gauntlet',
    category: 'court',
    tags: ['brawler', 'rebel', 'strength', 'oath', 'might'],
    render: (sw) => (
      <>
        <path d="M7 11V8a1.5 1.5 0 0 1 3 0v2M10 9.5V7.5a1.5 1.5 0 0 1 3 0v2M13 9.5V8a1.5 1.5 0 0 1 3 0v3.5" strokeWidth={sw} />
        <path d="M16 10.5a1.5 1.5 0 0 1 2.5 1.2v2.8c0 3-2.2 5.5-5.5 5.5h-1.5c-3 0-5-2-5-5v-3.5" strokeWidth={sw} />
      </>
    ),
  },
  {
    key: 'scales',
    label: 'Scales of Justice',
    category: 'court',
    tags: ['judge', 'balance', 'law', 'verdict', 'merchant'],
    render: (sw) => (
      <>
        <path d="M12 4v16M8 20h8M5 8h14" strokeWidth={sw} />
        <path d="M5 8 3.2 13.5a2.5 2.5 0 0 0 3.6 0L5 8ZM19 8l-1.8 5.5a2.5 2.5 0 0 0 3.6 0L19 8Z" strokeWidth={sw * 0.9} />
      </>
    ),
  },
  {
    key: 'gavel',
    label: 'Magistrate Gavel',
    category: 'court',
    tags: ['vote', 'tribunal', 'trial', 'council', 'verdict'],
    render: (sw) => (
      <>
        <path d="m14 5 5 5-3 3-5-5 3-3Z" strokeWidth={sw} />
        <path d="m12.5 10.5-6.5 6.5M5 20h10" strokeWidth={sw} />
      </>
    ),
  },
  {
    key: 'key',
    label: 'Skeleton Key',
    category: 'court',
    tags: ['jailer', 'warden', 'secret', 'unlock', 'gatekeeper'],
    render: (sw) => (
      <>
        <circle cx="8" cy="12" r="4" strokeWidth={sw} />
        <path d="M12 12h8.5M17 12v3M20 12v2.5" strokeWidth={sw} />
      </>
    ),
  },
  {
    key: 'chain',
    label: 'Iron Shackles',
    category: 'court',
    tags: ['prisoner', 'bound', 'curse', 'link', 'captive'],
    render: (sw) => (
      <>
        <rect x="4" y="9" width="7.5" height="6" rx="3" strokeWidth={sw} />
        <rect x="12.5" y="9" width="7.5" height="6" rx="3" strokeWidth={sw} />
        <path d="M9.5 12h5" strokeWidth={sw} />
      </>
    ),
  },
  {
    key: 'ring',
    label: 'Signet Ring',
    category: 'court',
    tags: ['noble', 'pact', 'heir', 'wedding', 'secret society'],
    render: (sw) => (
      <>
        <circle cx="12" cy="14" r="5.5" strokeWidth={sw} />
        <path d="M9.5 8.5 12 4.5l2.5 4" strokeWidth={sw} />
      </>
    ),
  },
  {
    key: 'jester',
    label: 'Fool Cap',
    category: 'court',
    tags: ['jester', 'fool', 'trickster', 'chaos', 'tanner'],
    render: (sw) => (
      <>
        <path d="M5 17.5h14l-1.2-6c-1.5 1-3 1.5-5.8 1.5s-4.3-.5-5.8-1.5L5 17.5Z" strokeWidth={sw} />
        <path d="M6.2 11.5C5 8 7.5 6 10 8.5c.8-2.5 3.2-2.5 4 0 2.5-2.5 5-.5 3.8 3" strokeWidth={sw} />
        <circle cx="5.5" cy="7" r="1" strokeWidth={sw * 0.85} />
        <circle cx="12" cy="5" r="1" strokeWidth={sw * 0.85} />
        <circle cx="18.5" cy="7" r="1" strokeWidth={sw * 0.85} />
      </>
    ),
  },
  {
    key: 'chess',
    label: 'Grandmaster Knight',
    category: 'court',
    tags: ['strategy', 'gambit', 'schemer', 'mastermind', 'pawn'],
    render: (sw) => (
      <>
        <path d="M7 19.5h10M8.5 19.5l1-4.5c-2.5-1-3-3.5-1.5-5.5L9.5 7l-1-2.5L12 5.5c3.2.5 5 3 4.5 6.5-.3 2-1 4-1 7.5" strokeWidth={sw} />
        <circle cx="11" cy="8.5" r="0.8" fill="currentColor" stroke="none" />
      </>
    ),
  },
  {
    key: 'dice',
    label: 'Bone Dice',
    category: 'court',
    tags: ['gambler', 'luck', 'chance', 'wager', 'fate'],
    render: (sw) => (
      <>
        <rect x="4.5" y="4.5" width="15" height="15" rx="2.5" strokeWidth={sw} />
        <circle cx="8.5" cy="8.5" r="1" fill="currentColor" stroke="none" />
        <circle cx="15.5" cy="8.5" r="1" fill="currentColor" stroke="none" />
        <circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" />
        <circle cx="8.5" cy="15.5" r="1" fill="currentColor" stroke="none" />
        <circle cx="15.5" cy="15.5" r="1" fill="currentColor" stroke="none" />
      </>
    ),
  },
  {
    key: 'coin_heads',
    label: 'Tavern Coin (Heads)',
    category: 'court',
    tags: ['coin', 'fair coin', 'lantern', 'sun', 'luck', 'tavern', 'heads'],
    render: (sw) => (
      <>
        <circle cx="12" cy="12" r="9.2" strokeWidth={sw} />
        <circle cx="12" cy="12" r="7.2" strokeWidth={sw * 0.6} strokeDasharray="1.3 1.3" />
        <path d="M9.5 10h5l-.6 5.2h-3.8z" strokeWidth={sw * 0.85} />
        <path d="M10.2 10l1.8-2.2 1.8 2.2M12 11.7v2" strokeWidth={sw * 0.8} />
      </>
    ),
  },
  {
    key: 'coin_tails',
    label: 'Tavern Coin (Tails)',
    category: 'court',
    tags: ['coin', 'fair coin', 'moon', 'key', 'luck', 'tavern', 'tails'],
    render: (sw) => (
      <>
        <circle cx="12" cy="12" r="9.2" strokeWidth={sw} />
        <circle cx="12" cy="12" r="7.2" strokeWidth={sw * 0.6} strokeDasharray="1.3 1.3" />
        <path d="M12.4 7.8a4.2 4.2 0 1 0 3.4 6.7 3.4 3.4 0 1 1-3.4-6.7z" strokeWidth={sw * 0.85} />
        <circle cx="14.6" cy="9.4" r="0.8" fill="currentColor" stroke="none" />
      </>
    ),
  },
  {
    key: 'compass',
    label: 'Compass Rose',
    category: 'court',
    tags: ['empath', 'direction', 'traveler', 'wanderer', 'navigator'],
    render: (sw) => (
      <>
        <circle cx="12" cy="12" r="8" strokeWidth={sw} />
        <path d="m15.5 8.5-2 5-5 2 2-5 5-2Z" strokeWidth={sw} />
      </>
    ),
  },
  {
    key: 'anchor',
    label: 'Harbor Anchor',
    category: 'court',
    tags: ['sailor', 'captain', 'sea', 'port', 'voyage'],
    render: (sw) => (
      <>
        <circle cx="12" cy="5.5" r="2" strokeWidth={sw} />
        <path d="M12 7.5V20M8.5 10.5h7M5.5 14a6.5 6.5 0 0 0 13 0" strokeWidth={sw} />
      </>
    ),
  },
  {
    key: 'clock',
    label: 'Pocket Watch',
    category: 'court',
    tags: ['clockmaker', 'time', 'midnight', 'hour', 'tick'],
    render: (sw) => (
      <>
        <circle cx="12" cy="13" r="7" strokeWidth={sw} />
        <path d="M10 3.5h4M12 3.5V6M12 9.5V13l2.8 1.8" strokeWidth={sw} />
      </>
    ),
  },
  {
    key: 'gear',
    label: 'Brass Cog',
    category: 'court',
    tags: ['tinker', 'clockmaker', 'craft', 'machine', 'artificer'],
    render: (sw) => (
      <>
        <circle cx="12" cy="12" r="3" strokeWidth={sw} />
        <path d="M12 4v2.2M12 17.8V20M4 12h2.2M17.8 12H20M6.3 6.3l1.6 1.6M16.1 16.1l1.6 1.6M17.7 6.3l-1.6 1.6M7.9 16.1l-1.6 1.6" strokeWidth={sw * 1.15} />
        <circle cx="12" cy="12" r="6" strokeWidth={sw * 0.9} />
      </>
    ),
  },
  {
    key: 'wax_seal',
    label: 'Wax Seal',
    category: 'court',
    tags: ['stamp', 'decree', 'envoy', 'official', 'crest'],
    render: (sw) => (
      <>
        <circle cx="12" cy="10.5" r="5.5" strokeWidth={sw} />
        <circle cx="12" cy="10.5" r="2.5" strokeWidth={sw * 0.85} />
        <path d="M9.5 15.5 8 20.5l4-1.8 4 1.8-1.5-5" strokeWidth={sw} />
      </>
    ),
  },
];

export const TOKEN_ICON_MAP: Record<string, TokenIconDef> = Object.fromEntries(
  TOKEN_ICON_LIBRARY.map((icon) => [icon.key, icon])
);

export const VALID_ICON_KEYS: string[] = TOKEN_ICON_LIBRARY.map((icon) => icon.key);

export const TokenGlyph: React.FC<{
  iconKey?: string;
  size: number;
  strokeWidth?: number;
  style?: React.CSSProperties;
}> = ({ iconKey, size, strokeWidth = 1.9, style }) => {
  const def = (iconKey && TOKEN_ICON_MAP[iconKey]) || TOKEN_ICON_MAP.star;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={style}
      aria-hidden="true"
    >
      {def.render(strokeWidth)}
    </svg>
  );
};
