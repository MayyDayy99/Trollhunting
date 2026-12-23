/* ============================================================================
   1) PARAMÉTERTÉR — a "végtelen troll" alkatrész-készlete
   ========================================================================== */
/* KIAD: PARTS, SKINS, EL_SKIN, NAME_ADJ, NAME_NOUN, BOSS_TITLE */
const PARTS = {
  nose:   ['bulb', 'hook', 'flat', 'long', 'snout', 'slit'],
  ear:    ['leaf', 'bat', 'droop', 'fin', 'stub'],
  horn:   ['none', 'spike', 'ram', 'antler', 'crown', 'single', 'bull', 'backswept', 'stub'],
  tusk:   ['none', 'up', 'sabre', 'boar', 'double', 'fangs'],
  hair:   ['none', 'mohawk', 'mane', 'topknot', 'beard', 'braids'],
  crest:  ['none', 'spines', 'fin', 'plates', 'shrooms', 'crystals'],
  growth: ['glowShroom', 'pustule', 'crystal', 'vine', 'shelf'],
  gear:   ['kilt', 'flap', 'pauldron', 'spikePauldron', 'bracers', 'necklace', 'noseRing', 'earring', 'armband', 'bandolier', 'mantle', 'trophy', 'scarf', 'hood', 'jars', 'chain', 'greaves', 'mask'],
  weapon: ['none', 'club', 'maul', 'daggers', 'spear', 'axe', 'staff', 'flail', 'trunk', 'boulder', 'shield'],
  wound:  ['scars', 'missingEye', 'brokenHorn', 'tornEar', 'hookArm', 'oldArrows'],
  pattern: ['none', 'spots', 'stripes', 'mask', 'freckles', 'gloves'],
};

/* BŐR-PALETTÁK (sRGB). Nem véletlen színek: kasztonként összeválogatott, egymáshoz illő készletek —
   [alap, has, hát/árnyék, akcentus (orr, fül, bütyök), szem]. A mag csak finoman tolja az árnyalatot. */
const SKINS = {
  grunt:   [[0x7faa52, 0xd8d69a, 0x2f5a3c, 0xc8694a, 0xffb43a], [0x4f9d8e, 0xc6dcb4, 0x1f4a55, 0xd07a68, 0xffd24a], [0xc09450, 0xf0d9a2, 0x6b4428, 0xc4513a, 0x9dff6a], [0xb4604a, 0xecc094, 0x5a2a32, 0x7d2f3c, 0xffe066], [0x6c8bb4, 0xced8dc, 0x2d3f68, 0xb0667e, 0xffa23a], [0x93a84a, 0xe6dfa0, 0x4a5a26, 0xb0563e, 0xff7a3d]],
  brute:   [[0x8592a4, 0xd2ccba, 0x3a4458, 0xa8685a, 0xffce5a], [0x9a5c4a, 0xe0b48e, 0x43242a, 0x6a2a34, 0xffd86a], [0x7c8a5e, 0xd6cfa2, 0x38452e, 0xa8604a, 0xffb03a], [0x6a5f8c, 0xbfb2c8, 0x2b2748, 0xb8606e, 0xff7a4a], [0xb09468, 0xe8d8b0, 0x5c4430, 0xa85a42, 0x8fe8ff]],
  scout:   [[0xa8cc4c, 0xf0eeac, 0x4a8036, 0xe07a5a, 0xffe14a], [0xdd9444, 0xf8dfa6, 0x864626, 0xc04c3a, 0x7dff9a], [0x4cbca8, 0xd0ecc0, 0x1e6270, 0xe08a6a, 0xffd04a], [0xc27098, 0xf4cec6, 0x642e62, 0x8a3a6a, 0xd7ff5a], [0x7aa6d8, 0xdce8e4, 0x35508e, 0xd8788a, 0xffb84a]],
  shard:   [[0x7f90a8, 0xc8d0d4, 0x3c4a62, 0x6a7a94, 0x6fe8ff], [0x6e6a7e, 0xb8b0ae, 0x33303f, 0x8a6a5a, 0xffb84a], [0x6aa392, 0xc8dcc4, 0x2c5450, 0x5a8a7a, 0x9dff8a], [0xa87e66, 0xe0ccb0, 0x563c38, 0x8a5a4a, 0xff8ad0]],
  shaman:  [[0x9474bc, 0xdecbe0, 0x412f6e, 0xe0906a, 0x6fe0ff], [0x449aa0, 0xc4e2cc, 0x1d4a60, 0xd88a72, 0xffd86a], [0xc4b890, 0xf0e8cc, 0x6a5a4c, 0xa85a54, 0x7affc0], [0xa84e60, 0xe8bca4, 0x521f3c, 0x742a4a, 0x8ff0ff]],
  spitter: [[0xacc23e, 0xf6ee98, 0x53702a, 0xd8683e, 0xffb02a], [0x9462a6, 0xd6e07a, 0x472a5e, 0xb04a8a, 0xc6ff4a], [0xd4b042, 0xfaeeb0, 0x7c5a22, 0xb84a34, 0x8aff6a], [0x5aa678, 0xe6e89a, 0x235a4c, 0xd87a4a, 0xffe04a]],
  wisp:    [[0x2f6fa4, 0xf0e6cc, 0x122c50, 0x6fd8ff, 0x8ff0ff], [0x6a4ea6, 0xeee2d0, 0x28194e, 0xc49cff, 0xd8b4ff], [0x2a8a7c, 0xeae8cc, 0x103c40, 0x6affc8, 0x9dffd8], [0x8a3c5c, 0xf0dcc8, 0x3a1430, 0xff8ab0, 0xffb0c8]],
};
/* az elemi trollok bőre az elem felé húz: [alap, has, hát, izzás] */
const EL_SKIN = { fire: [0x6a3a34, 0xb8603c, 0x2a1a20, 0xff6a24], ice: [0x8cc4e4, 0xe6f6fc, 0x3a6aa4, 0x9ae4ff], poison: [0x7fae38, 0xdcee7a, 0x3a5a22, 0xa8f040], lightning: [0x7a6cc4, 0xd4ccf4, 0x33286e, 0xb8a4ff] };

/* név-generátor (magyar) — minden troll saját nevet kap, ez adja a "mind más" érzetet */
const NAME_ADJ = ['Mohás', 'Rőt', 'Vén', 'Csorba', 'Görbe', 'Kőbőrű', 'Hamvas', 'Zuzmós', 'Félszemű', 'Tüskés',
  'Bűzös', 'Nyirkos', 'Agyaras', 'Ködjáró', 'Sáros', 'Zörgő', 'Fagyos', 'Parázs', 'Villámverte', 'Mérges',
  'Púpos', 'Vasfogú', 'Sánta', 'Repedt', 'Sötét', 'Bozontos', 'Rozsdás', 'Vicsorgó', 'Suta', 'Tarajos'];
const NAME_NOUN = ['Gubó', 'Vadar', 'Bunkó', 'Csülök', 'Marok', 'Rönk', 'Görgeteg', 'Karom', 'Pofa', 'Csont',
  'Tuskó', 'Zsombék', 'Görcs', 'Rög', 'Dorong', 'Agyar', 'Kolonc', 'Szuszék', 'Bögöly', 'Kobak',
  'Mancs', 'Bendő', 'Toportyán', 'Kőmál', 'Süveg', 'Zsúp', 'Bocskor', 'Vinkó', 'Hanga', 'Torzsa'];
const BOSS_TITLE = ['a Vénhedt', 'a Mohakirály', 'a Sziklatörő', 'a Ködúr', 'az Elsőszülött', 'a Csontgyűjtő',
  'a Lápfejedelem', 'a Százsebű', 'a Gyökérrágó', 'az Éjszülte'];

