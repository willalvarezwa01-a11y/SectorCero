import {
  AttachmentOption,
  CamoId,
  ComputedWeaponStats,
  MagId,
  MuzzleId,
  OpticId,
  WeaponCustomization,
  WeaponId,
  WeaponSpec,
} from '../types/game';

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  glock19: {
    id: 'glock19',
    name: 'Glock 19 Tactical',
    caliber: '9×19mm Parabellum',
    category: 'Pistola',
    description:
      'Pistola compacta de servicio policial con corredera mecanizada, recarga relámpago y precisión quirúrgica en ráfagas cortas.',
    unlockLevel: 1,
    fireMode: 'semi',
    damage: 38,
    pellets: 1,
    fireRateRpm: 460,
    magSize: 17,
    reloadTimeSec: 1.15,
    recoilKick: 1.25,
    spreadDeg: 1.0,
    adsSpreadDeg: 0.16,
    adsFov: 56,
    armorPenetration: 0.88,
  },
  mp5a3: {
    id: 'mp5a3',
    name: 'HK MP5A3',
    caliber: '9×19mm NATO',
    category: 'Subfusil',
    description:
      'Subfusil de cierre por rodillos con cadencia fulminante y retroceso mínimo ideal para limpiar sectores cerrados.',
    unlockLevel: 1,
    fireMode: 'auto',
    damage: 27,
    pellets: 1,
    fireRateRpm: 800,
    magSize: 32,
    reloadTimeSec: 1.55,
    recoilKick: 0.95,
    spreadDeg: 1.65,
    adsSpreadDeg: 0.35,
    adsFov: 54,
    armorPenetration: 0.86,
  },
  p90: {
    id: 'p90',
    name: 'FN P90 Tactical',
    caliber: '5.7×28mm SS190',
    category: 'Subfusil',
    description:
      'PDW futurista con cargador superior horizontal de 50 cartuchos perforantes de alta velocidad y movilidad extrema.',
    unlockLevel: 1,
    fireMode: 'auto',
    damage: 26,
    pellets: 1,
    fireRateRpm: 920,
    magSize: 50,
    reloadTimeSec: 1.85,
    recoilKick: 0.72,
    spreadDeg: 1.45,
    adsSpreadDeg: 0.26,
    adsFov: 52,
    armorPenetration: 1.15,
  },
  kriss_vector: {
    id: 'kriss_vector',
    name: 'KRISS Vector .45',
    caliber: '.45 ACP Super V',
    category: 'Subfusil',
    description:
      'Subfusil táctico de retroceso compensado verticalmente y cadencia extrema de 1020 RPM para neutralizar objetivos a corta y media distancia.',
    unlockLevel: 2,
    fireMode: 'auto',
    damage: 29,
    pellets: 1,
    fireRateRpm: 1020,
    magSize: 30,
    reloadTimeSec: 1.5,
    recoilKick: 0.78,
    spreadDeg: 1.55,
    adsSpreadDeg: 0.28,
    adsFov: 53,
    armorPenetration: 0.94,
  },
  m4a1: {
    id: 'm4a1',
    name: 'M4A1 SOPMOD',
    caliber: '5.56×45mm NATO',
    category: 'Carabina',
    description:
      'Carabina modular de fuerzas especiales. Equilibrio letal entre cadencia, alcance efectivo y penetración táctica.',
    unlockLevel: 2,
    unlockMissionName: 'Operación Muelle Sur',
    fireMode: 'auto',
    damage: 39,
    pellets: 1,
    fireRateRpm: 720,
    magSize: 30,
    reloadTimeSec: 1.75,
    recoilKick: 1.3,
    spreadDeg: 1.35,
    adsSpreadDeg: 0.2,
    adsFov: 49,
    armorPenetration: 1.1,
  },
  ak47: {
    id: 'ak47',
    name: 'AK-47 Tactical Alpha',
    caliber: '7.62×39mm M43',
    category: 'Rifle Táctico',
    description:
      'Plataforma Kalashnikov modernizada con guardamanos M-LOK y riel superior. Gran pegada por impacto y fiabilidad brutal contra chalecos.',
    unlockLevel: 3,
    unlockMissionName: 'Asalto a la Ciudadela',
    fireMode: 'auto',
    damage: 49,
    pellets: 1,
    fireRateRpm: 600,
    magSize: 30,
    reloadTimeSec: 1.9,
    recoilKick: 1.7,
    spreadDeg: 1.55,
    adsSpreadDeg: 0.22,
    adsFov: 48,
    armorPenetration: 1.25,
  },
  fn_fal: {
    id: 'fn_fal',
    name: 'FN FAL Para 7.62',
    caliber: '7.62×51mm NATO',
    category: 'Rifle Táctico',
    description:
      'Fusil de batalla semiautomático/automático pesado de largo alcance. Excelente penetración de blindaje y precisión sostenida.',
    unlockLevel: 1,
    fireMode: 'auto',
    damage: 62,
    pellets: 1,
    fireRateRpm: 460,
    magSize: 20,
    reloadTimeSec: 1.95,
    recoilKick: 1.95,
    spreadDeg: 1.3,
    adsSpreadDeg: 0.14,
    adsFov: 46,
    armorPenetration: 1.42,
  },
  benelli_m4: {
    id: 'benelli_m4',
    name: 'Benelli M4 Tactical',
    caliber: 'Calibre 12 Buckshot',
    category: 'Escopeta',
    description:
      'Escopeta semiautomática de combate con sistema Argo. Dispara 8 postas de tungsteno capaces de destrozar coberturas y blindados.',
    unlockLevel: 3,
    unlockMissionName: 'Blackout en Refinería',
    fireMode: 'semi',
    damage: 21,
    pellets: 8,
    fireRateRpm: 230,
    magSize: 8,
    reloadTimeSec: 2.05,
    recoilKick: 3.1,
    spreadDeg: 4.4,
    adsSpreadDeg: 2.7,
    adsFov: 56,
    armorPenetration: 1.0,
  },
  spas12: {
    id: 'spas12',
    name: 'Franchi SPAS-12',
    caliber: 'Calibre 12 Magnum',
    category: 'Escopeta',
    description:
      'Escopeta táctica icónica con escudo térmico perforado y culata plegable. Descarga 9 postas pesadas ideales para asaltar edificios.',
    unlockLevel: 2,
    fireMode: 'semi',
    damage: 23,
    pellets: 9,
    fireRateRpm: 260,
    magSize: 8,
    reloadTimeSec: 2.15,
    recoilKick: 3.3,
    spreadDeg: 4.1,
    adsSpreadDeg: 2.4,
    adsFov: 55,
    armorPenetration: 1.08,
  },
  scar_h: {
    id: 'scar_h',
    name: 'FN SCAR-H MK17',
    caliber: '7.62×51mm NATO',
    category: 'Rifle Táctico',
    description:
      'Rifle de asalto pesado calibre 7.62. Perforación superior contra blindajes y multiplicador devastador en tiros a la cabeza.',
    unlockLevel: 4,
    unlockMissionName: 'Tormenta en el Cañón',
    fireMode: 'auto',
    damage: 58,
    pellets: 1,
    fireRateRpm: 530,
    magSize: 22,
    reloadTimeSec: 1.95,
    recoilKick: 1.9,
    spreadDeg: 1.35,
    adsSpreadDeg: 0.12,
    adsFov: 45,
    armorPenetration: 1.38,
  },
  vss_vintorez: {
    id: 'vss_vintorez',
    name: 'VSS Vintorez',
    caliber: '9×39mm SP-6 Subsónico',
    category: 'Francotirador',
    description:
      'Rifle de tirador selecto integralmente silenciado. Disparo automático sigiloso de alto poder perforante a media y larga distancia.',
    unlockLevel: 2,
    fireMode: 'auto',
    damage: 74,
    pellets: 1,
    fireRateRpm: 420,
    magSize: 16,
    reloadTimeSec: 1.75,
    recoilKick: 1.35,
    spreadDeg: 0.9,
    adsSpreadDeg: 0.06,
    adsFov: 38,
    armorPenetration: 1.48,
  },
  m24_sws: {
    id: 'm24_sws',
    name: 'Remington M24 SWS',
    caliber: '7.62×51mm Match',
    category: 'Francotirador',
    description:
      'Rifle de precisión militar de cerrojo con cañón acanalado pesado. Perfora blindajes de jefes y abate objetivos de un solo tiro a la cabeza.',
    unlockLevel: 5,
    unlockMissionName: 'Emboscada en Barrio Sur',
    fireMode: 'semi',
    damage: 165,
    pellets: 1,
    fireRateRpm: 92,
    magSize: 6,
    reloadTimeSec: 2.15,
    recoilKick: 3.4,
    spreadDeg: 1.6,
    adsSpreadDeg: 0.03,
    adsFov: 34,
    armorPenetration: 1.6,
  },
  barrett_m82: {
    id: 'barrett_m82',
    name: 'Barrett M82A1 .50',
    caliber: '.50 BMG Antimaterial',
    category: 'Francotirador',
    description:
      'Fusil antimaterial semiautomático calibre .50. Destroza vehículos, blindajes Nivel 3 y objetivos a más de 400 metros.',
    unlockLevel: 3,
    fireMode: 'semi',
    damage: 225,
    pellets: 1,
    fireRateRpm: 110,
    magSize: 10,
    reloadTimeSec: 2.65,
    recoilKick: 4.4,
    spreadDeg: 1.8,
    adsSpreadDeg: 0.02,
    adsFov: 30,
    armorPenetration: 1.9,
  },
  m249_saw: {
    id: 'm249_saw',
    name: 'FN M249 SAW',
    caliber: '5.56×45mm Cinta',
    category: 'Ametralladora',
    description:
      'Ametralladora ligera alimentada por cinta con cajón de 100 cartuchos. Demuele coberturas y jefes blindados en segundos.',
    unlockLevel: 6,
    unlockMissionName: 'Fortaleza del Valle Alpino',
    fireMode: 'auto',
    damage: 41,
    pellets: 1,
    fireRateRpm: 750,
    magSize: 100,
    reloadTimeSec: 2.75,
    recoilKick: 1.5,
    spreadDeg: 2.0,
    adsSpreadDeg: 0.38,
    adsFov: 52,
    armorPenetration: 1.3,
  },
  rpg7: {
    id: 'rpg7',
    name: 'RPG-7 Táctico',
    caliber: 'Ojiva HEAT 85mm',
    category: 'Lanzacohetes',
    description:
      'Lanzacohetes antitanque de carga hueca. Detona al impacto con onda expansiva capaz de volar obstáculos, vehículos y escuadrones.',
    unlockLevel: 1,
    fireMode: 'semi',
    damage: 310,
    pellets: 1,
    fireRateRpm: 52,
    magSize: 1,
    reloadTimeSec: 2.15,
    recoilKick: 4.2,
    spreadDeg: 0.5,
    adsSpreadDeg: 0.08,
    adsFov: 48,
    armorPenetration: 1.75,
    isExplosive: true,
    blastRadius: 6.8,
  },
};

export const WEAPON_ORDER: WeaponId[] = [
  'glock19',
  'mp5a3',
  'p90',
  'kriss_vector',
  'm4a1',
  'ak47',
  'fn_fal',
  'benelli_m4',
  'spas12',
  'scar_h',
  'vss_vintorez',
  'm24_sws',
  'barrett_m82',
  'm249_saw',
  'rpg7',
];

export function getShortWeaponName(id: WeaponId): string {
  switch (id) {
    case 'glock19':
      return 'Glock 19';
    case 'mp5a3':
      return 'MP5A3';
    case 'p90':
      return 'FN P90';
    case 'kriss_vector':
      return 'Vector .45';
    case 'm4a1':
      return 'M4A1';
    case 'ak47':
      return 'AK-47';
    case 'fn_fal':
      return 'FN FAL';
    case 'benelli_m4':
      return 'Benelli M4';
    case 'spas12':
      return 'SPAS-12';
    case 'scar_h':
      return 'SCAR-H';
    case 'vss_vintorez':
      return 'VSS Vintorez';
    case 'm24_sws':
      return 'M24 SWS';
    case 'barrett_m82':
      return 'Barrett .50';
    case 'm249_saw':
      return 'M249 SAW';
    case 'rpg7':
      return 'RPG-7';
  }
}

export const OPTIC_OPTIONS: AttachmentOption<OpticId>[] = [
  { id: 'iron', name: 'Miras de Hierro', subtitle: 'Estándar de fábrica', cost: 0, requiredLevel: 1 },
  { id: 'red_dot', name: 'Punto Rojo Reflex', subtitle: 'Adquisición rápida +15% precisión', cost: 180, requiredLevel: 1 },
  { id: 'holo', name: 'Holográfica EOTech', subtitle: 'Retícula táctica y zoom 1.25x', cost: 340, requiredLevel: 2 },
  { id: 'acog_2x', name: 'Mira ACOG 2.5x', subtitle: 'Óptica prismática de largo alcance', cost: 520, requiredLevel: 3 },
];

export const MUZZLE_OPTIONS: AttachmentOption<MuzzleId>[] = [
  { id: 'standard', name: 'Bocacha Estándar', subtitle: 'Configuración base', cost: 0, requiredLevel: 1 },
  { id: 'compensator', name: 'Compensador Táctico', subtitle: '-28% retroceso vertical', cost: 240, requiredLevel: 1 },
  { id: 'suppressor', name: 'Supresor QD', subtitle: 'Disparo silenciado, sin fogonazo, +10% precisión', cost: 420, requiredLevel: 2 },
];

export const MAG_OPTIONS: AttachmentOption<MagId>[] = [
  { id: 'standard', name: 'Cargador Estándar', subtitle: 'Capacidad nominal', cost: 0, requiredLevel: 1 },
  { id: 'extended', name: 'Cargador Extendido', subtitle: '+40% munición por cargador', cost: 260, requiredLevel: 1 },
];

export const CAMO_OPTIONS: AttachmentOption<CamoId>[] = [
  { id: 'black', name: 'Negro Anodizado', subtitle: 'Acabado táctico mate', cost: 0, requiredLevel: 1 },
  { id: 'desert_tan', name: 'Arena Desierto (FDE)', subtitle: 'Cerakote árido', cost: 150, requiredLevel: 1 },
  { id: 'olive_drab', name: 'Oliva Militar', subtitle: 'Verde táctico OTAN', cost: 200, requiredLevel: 1 },
  { id: 'urban_steel', name: 'Titanio Urbano', subtitle: 'Acero cepillado grafito', cost: 320, requiredLevel: 2 },
  { id: 'gold_prestige', name: 'Acero Dorado', subtitle: 'Edición de prestigio', cost: 650, requiredLevel: 3 },
];

export const DEFAULT_WEAPON_CONFIG: WeaponCustomization = {
  optic: 'iron',
  muzzle: 'standard',
  magazine: 'standard',
  camo: 'black',
};

export function computeWeaponStats(id: WeaponId, config: WeaponCustomization): ComputedWeaponStats {
  const base = WEAPONS[id];
  let recoilMul = 1.0;
  let spreadMul = 1.0;
  let adsSpreadMul = 1.0;
  let adsFov = base.adsFov;
  let damageMul = 1.0;
  let magSize = base.magSize;
  let reloadTimeSec = base.reloadTimeSec;
  let suppressed = id === 'vss_vintorez';

  if (config.optic === 'red_dot') {
    adsSpreadMul *= 0.72;
    adsFov -= 3;
  } else if (config.optic === 'holo') {
    adsSpreadMul *= 0.6;
    adsFov -= 7;
  } else if (config.optic === 'acog_2x') {
    adsSpreadMul *= 0.4;
    adsFov = Math.min(34, base.adsFov - 18);
    damageMul *= 1.06;
  }

  if (config.muzzle === 'compensator') {
    recoilMul *= 0.72;
    spreadMul *= 0.88;
  } else if (config.muzzle === 'suppressor') {
    recoilMul *= 0.86;
    spreadMul *= 0.85;
    adsSpreadMul *= 0.82;
    suppressed = true;
  }

  if (config.magazine === 'extended') {
    if (id === 'benelli_m4' || id === 'spas12') magSize = 11;
    else if (id === 'm24_sws') magSize = 8;
    else if (id === 'barrett_m82') magSize = 14;
    else if (id === 'vss_vintorez') magSize = 24;
    else if (id === 'p90') magSize = 65;
    else if (id === 'm249_saw') magSize = 150;
    else if (id === 'rpg7') magSize = 2;
    else magSize = Math.round(base.magSize * 1.4);
    reloadTimeSec *= 1.1;
  }

  return {
    damage: Math.round(base.damage * damageMul),
    pellets: base.pellets,
    fireRateRpm: base.fireRateRpm,
    magSize,
    reloadTimeSec,
    recoilKick: Number((base.recoilKick * recoilMul).toFixed(2)),
    spreadDeg: Number((base.spreadDeg * spreadMul).toFixed(2)),
    adsSpreadDeg: Number((base.adsSpreadDeg * adsSpreadMul).toFixed(2)),
    adsFov,
    armorPenetration: base.armorPenetration,
    suppressed,
    fireMode: base.fireMode,
    optic: config.optic,
    muzzle: config.muzzle,
    magazine: config.magazine,
    camo: config.camo,
    isExplosive: base.isExplosive,
    blastRadius: base.blastRadius,
  };
}
