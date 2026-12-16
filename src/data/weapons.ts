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
      'Pistola compacta de servicio policial con corredera mecanizada, recarga veloz y precisión quirúrgica en ráfagas cortas.',
    unlockLevel: 1,
    fireMode: 'semi',
    damage: 34,
    pellets: 1,
    fireRateRpm: 420,
    magSize: 15,
    reloadTimeSec: 1.25,
    recoilKick: 1.4,
    spreadDeg: 1.2,
    adsSpreadDeg: 0.2,
    adsFov: 56,
    armorPenetration: 0.85,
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
    damage: 24,
    pellets: 1,
    fireRateRpm: 760,
    magSize: 30,
    reloadTimeSec: 1.75,
    recoilKick: 1.05,
    spreadDeg: 1.9,
    adsSpreadDeg: 0.45,
    adsFov: 54,
    armorPenetration: 0.82,
  },
  kriss_vector: {
    id: 'kriss_vector',
    name: 'KRISS Vector .45',
    caliber: '.45 ACP Super V',
    category: 'Subfusil',
    description:
      'Subfusil táctico de retroceso compensado verticalmente y cadencia extrema de 960 RPM para neutralizar objetivos a corta y media distancia.',
    unlockLevel: 2,
    fireMode: 'auto',
    damage: 27,
    pellets: 1,
    fireRateRpm: 960,
    magSize: 28,
    reloadTimeSec: 1.65,
    recoilKick: 0.85,
    spreadDeg: 1.75,
    adsSpreadDeg: 0.36,
    adsFov: 53,
    armorPenetration: 0.9,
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
    damage: 36,
    pellets: 1,
    fireRateRpm: 670,
    magSize: 30,
    reloadTimeSec: 1.9,
    recoilKick: 1.45,
    spreadDeg: 1.6,
    adsSpreadDeg: 0.25,
    adsFov: 50,
    armorPenetration: 1.05,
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
    damage: 46,
    pellets: 1,
    fireRateRpm: 580,
    magSize: 30,
    reloadTimeSec: 2.05,
    recoilKick: 1.85,
    spreadDeg: 1.75,
    adsSpreadDeg: 0.28,
    adsFov: 49,
    armorPenetration: 1.22,
  },
  benelli_m4: {
    id: 'benelli_m4',
    name: 'Benelli M4 Tactical',
    caliber: 'Calibre 12 Buckshot',
    category: 'Escopeta',
    description:
      'Escopeta semiautomática de combate con sistema Argo. Dispara 8 postas de tungsteno capaces de derribar blindados de un impacto.',
    unlockLevel: 3,
    unlockMissionName: 'Blackout en Refinería',
    fireMode: 'semi',
    damage: 19,
    pellets: 8,
    fireRateRpm: 210,
    magSize: 7,
    reloadTimeSec: 2.25,
    recoilKick: 3.4,
    spreadDeg: 4.8,
    adsSpreadDeg: 3.1,
    adsFov: 56,
    armorPenetration: 0.95,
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
    damage: 56,
    pellets: 1,
    fireRateRpm: 500,
    magSize: 20,
    reloadTimeSec: 2.1,
    recoilKick: 2.1,
    spreadDeg: 1.5,
    adsSpreadDeg: 0.14,
    adsFov: 46,
    armorPenetration: 1.35,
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
    damage: 145,
    pellets: 1,
    fireRateRpm: 85,
    magSize: 5,
    reloadTimeSec: 2.4,
    recoilKick: 3.6,
    spreadDeg: 1.8,
    adsSpreadDeg: 0.04,
    adsFov: 36,
    armorPenetration: 1.5,
  },
  m249_saw: {
    id: 'm249_saw',
    name: 'FN M249 SAW',
    caliber: '5.56×45mm Cinta',
    category: 'Ametralladora',
    description:
      'Ametralladora ligera alimentada por cinta con cajón de 100 cartuchos. Fuego de supresión imparable diseñado para demoler jefes blindados.',
    unlockLevel: 6,
    unlockMissionName: 'Fortaleza del Valle Alpino',
    fireMode: 'auto',
    damage: 38,
    pellets: 1,
    fireRateRpm: 720,
    magSize: 100,
    reloadTimeSec: 3.0,
    recoilKick: 1.65,
    spreadDeg: 2.2,
    adsSpreadDeg: 0.45,
    adsFov: 52,
    armorPenetration: 1.25,
  },
  rpg7: {
    id: 'rpg7',
    name: 'RPG-7 Táctico',
    caliber: 'Ojiva HEAT 85mm',
    category: 'Lanzacohetes',
    description:
      'Lanzacohetes antitanque de carga hueca. Detona al impacto con onda expansiva capaz de barrer escuadrones y destruir blindaje de jefes.',
    unlockLevel: 1,
    fireMode: 'semi',
    damage: 280,
    pellets: 1,
    fireRateRpm: 48,
    magSize: 1,
    reloadTimeSec: 2.35,
    recoilKick: 4.5,
    spreadDeg: 0.6,
    adsSpreadDeg: 0.1,
    adsFov: 48,
    armorPenetration: 1.65,
    isExplosive: true,
    blastRadius: 6.2,
  },
};

export const WEAPON_ORDER: WeaponId[] = [
  'glock19',
  'mp5a3',
  'kriss_vector',
  'm4a1',
  'ak47',
  'benelli_m4',
  'scar_h',
  'm24_sws',
  'm249_saw',
  'rpg7',
];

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
  let suppressed = false;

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
    if (id === 'benelli_m4') magSize = 10;
    else if (id === 'm24_sws') magSize = 8;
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
