import { RpgClassId, RpgUpgrades } from '../types/game';

export interface RpgClassSpec {
  id: RpgClassId;
  name: string;
  roleTitle: string;
  description: string;
  bonusHp: number;
  bonusArmor: number;
  damageMultiplier: number;
  speedMultiplier: number;
  explosiveMultiplier: number;
  skillName: string;
  skillDesc: string;
  skillCooldownSec: number;
  accentHex: string;
}

export const RPG_CLASSES: Record<RpgClassId, RpgClassSpec> = {
  vanguardia: {
    id: 'vanguardia',
    name: 'Vanguardia',
    roleTitle: 'Asalto Rápido',
    description: 'Movilidad táctica y ráfagas letales para liderar cada ronda.',
    bonusHp: 15,
    bonusArmor: 15,
    damageMultiplier: 1.08,
    speedMultiplier: 1.14,
    explosiveMultiplier: 1.0,
    skillName: 'Furia Balística',
    skillDesc: '+45% daño y recarga ultrarrápida durante 7s.',
    skillCooldownSec: 18,
    accentHex: '#f59e0b',
  },
  titan: {
    id: 'titan',
    name: 'Titán Blindado',
    roleTitle: 'Tanque de Choque',
    description: 'Armadura pesada diseñada para resistir jefes en primera línea.',
    bonusHp: 45,
    bonusArmor: 70,
    damageMultiplier: 1.0,
    speedMultiplier: 0.96,
    explosiveMultiplier: 1.05,
    skillName: 'Escudo Balístico',
    skillDesc: 'Restaura +85 de blindaje y reduce daño recibido al 50%.',
    skillCooldownSec: 20,
    accentHex: '#38bdf8',
  },
  medico: {
    id: 'medico',
    name: 'Médico Táctico',
    roleTitle: 'Soporte de Escuadrón',
    description: 'Mantiene con vida al equipo completo en rondas online y offline.',
    bonusHp: 25,
    bonusArmor: 25,
    damageMultiplier: 1.0,
    speedMultiplier: 1.06,
    explosiveMultiplier: 1.0,
    skillName: 'Pulso Médico',
    skillDesc: 'Cura +65 HP a ti y a tus amigos en la sala al instante.',
    skillCooldownSec: 16,
    accentHex: '#10b981',
  },
  demolicion: {
    id: 'demolicion',
    name: 'Demolición RPG',
    roleTitle: 'Especialista Pesado',
    description: 'Maestro de explosivos con bonificación masiva para el RPG-7.',
    bonusHp: 20,
    bonusArmor: 35,
    damageMultiplier: 1.06,
    speedMultiplier: 1.0,
    explosiveMultiplier: 1.4,
    skillName: 'Sobrecarga HEAT',
    skillDesc: 'Disparo explosivo mejorado + recarga instantánea.',
    skillCooldownSec: 18,
    accentHex: '#ef4444',
  },
};

export const RPG_CLASS_ORDER: RpgClassId[] = ['vanguardia', 'titan', 'medico', 'demolicion'];

export interface RpgStatSpec {
  key: keyof RpgUpgrades;
  label: string;
  effect: string;
  maxRank: number;
  baseCost: number;
}

export const RPG_STAT_SPECS: RpgStatSpec[] = [
  {
    key: 'vitality',
    label: 'Vitalidad',
    effect: '+18 HP Máxima por rango',
    maxRank: 8,
    baseCost: 140,
  },
  {
    key: 'armor',
    label: 'Blindaje Kevlar',
    effect: '+18 Armadura Máxima por rango',
    maxRank: 8,
    baseCost: 140,
  },
  {
    key: 'firepower',
    label: 'Potencia de Fuego',
    effect: '+9% Daño en todas las armas',
    maxRank: 8,
    baseCost: 180,
  },
  {
    key: 'agility',
    label: 'Agilidad Táctica',
    effect: '+6% Velocidad de movimiento',
    maxRank: 6,
    baseCost: 150,
  },
];

export function getUpgradeCost(spec: RpgStatSpec, currentRank: number): number {
  return Math.round(spec.baseCost * (1 + currentRank * 0.45));
}

export function computeEffectiveRpgTotals(rpgClass: RpgClassId, upgrades: RpgUpgrades) {
  const cls = RPG_CLASSES[rpgClass];
  return {
    maxHp: 100 + cls.bonusHp + upgrades.vitality * 18,
    maxArmor: 60 + cls.bonusArmor + upgrades.armor * 18,
    damageMult: cls.damageMultiplier * (1 + upgrades.firepower * 0.09),
    speedMult: cls.speedMultiplier * (1 + upgrades.agility * 0.06),
    explosiveMult: cls.explosiveMultiplier * (1 + upgrades.firepower * 0.06),
  };
}
