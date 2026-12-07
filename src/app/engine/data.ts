/** Units and traits. Everything here is plain data; combat.ts gives it meaning. */

export type Dept = 'eng' | 'sales' | 'fin' | 'hr' | 'mkt' | 'legal';
export type Role = 'intern' | 'architect' | 'qa' | 'manager' | 'consultant' | 'analyst';
export type TraitId = Dept | Role;

export type AbilityKind =
  | 'nuke' // damage the target
  | 'splash' // damage the target and enemies next to it (radius in `extra`, default 1)
  | 'multi' // damage `extra` different random enemies
  | 'stun' // damage the target and stun it for `extra` ticks
  | 'freeze' // damage and stun the target and enemies next to it for `extra` ticks
  | 'stunAround' // damage and stun enemies next to the caster for `extra` ticks
  | 'heal' // heal the `extra` most hurt allies
  | 'shieldSelf' // shield the caster
  | 'shieldAllies' // shield the caster and allies next to it
  | 'buffAtk' // allies within 2 gain `power`% attack for the rest of the fight
  | 'buffAs' // allies within 2 gain `power`% attack speed for the rest of the fight
  | 'rally' // buffAtk + 1 gold (once per fight)
  | 'manaBurn' // damage the target and drain `extra` of its mana
  | 'execute' // damage the target, double below 40% health
  | 'drain' // damage the target and heal the caster as much
  | 'line' // damage every enemy in the target's column
  | 'row' // damage every enemy in the target's row
  | 'snipe' // damage + stun (`extra` ticks) the enemy with the highest attack
  | 'allEnemies' // damage every enemy
  | 'pctAll' // every enemy loses `power`% of its max health
  | 'teamwide' // heal every ally by `power` and give `extra`% attack
  | 'gold'; // damage the target; earn 1 gold, at most `extra` times per fight

export interface Ability {
  name: string;
  kind: AbilityKind;
  /** Damage, heal, shield or percent at one star. */
  power: number;
  extra?: number;
  desc: string;
}

export interface UnitDef {
  id: string;
  name: string;
  emoji: string;
  cost: 1 | 2 | 3 | 4 | 5;
  dept: Dept;
  role: Role;
  hp: number;
  atk: number;
  /** Attacks per second. */
  as: number;
  range: number;
  armor: number;
  mana: number;
  ability: Ability;
}

export interface TraitDef {
  id: TraitId;
  name: string;
  kind: 'dept' | 'role';
  color: string;
  thresholds: number[];
  /** One line per threshold. */
  effects: string[];
  blurb: string;
}

const u = (
  id: string,
  name: string,
  emoji: string,
  cost: UnitDef['cost'],
  dept: Dept,
  role: Role,
  hp: number,
  atk: number,
  as: number,
  range: number,
  armor: number,
  mana: number,
  ability: Ability,
): UnitDef => ({ id, name, emoji, cost, dept, role, hp, atk, as, range, armor, mana, ability });

export const UNITS: readonly UnitDef[] = [
  // ── Cost 1 ──────────────────────────────────────────────────────────────
  u('code_intern', 'Code Intern', '🧑‍💻', 1, 'eng', 'intern', 520, 48, 0.75, 1, 20, 60, {
    name: 'Copy-Paste Fix',
    kind: 'nuke',
    power: 180,
    desc: 'Hits the target for {p} damage.',
  }),
  u('cold_caller', 'Cold Caller', '📞', 1, 'sales', 'intern', 560, 48, 0.7, 1, 20, 70, {
    name: 'Cold Call',
    kind: 'gold',
    power: 150,
    extra: 1,
    desc: 'Hits the target for {p} damage and earns 1 gold (once per fight).',
  }),
  u('social_intern', 'Social Media Intern', '📱', 1, 'mkt', 'intern', 450, 40, 0.7, 3, 10, 60, {
    name: 'Viral Thread',
    kind: 'multi',
    power: 95,
    extra: 3,
    desc: 'Hits 3 random enemies for {p} damage each.',
  }),
  u('junior_dev', 'Junior Dev', '🐛', 1, 'eng', 'qa', 500, 46, 0.75, 2, 15, 70, {
    name: 'Found a Bug',
    kind: 'stun',
    power: 120,
    extra: 15,
    desc: 'Hits the target for {p} damage and stuns it for 1.5s.',
  }),
  u('receptionist', 'Receptionist', '🛎️', 1, 'hr', 'manager', 760, 36, 0.6, 1, 35, 80, {
    name: 'Please Hold',
    kind: 'shieldAllies',
    power: 150,
    desc: 'Shields itself and adjacent allies for {p}.',
  }),
  u('bookkeeper', 'Bookkeeper', '📒', 1, 'fin', 'analyst', 460, 50, 0.7, 3, 10, 70, {
    name: 'Double Entry',
    kind: 'multi',
    power: 120,
    extra: 2,
    desc: 'Hits 2 random enemies for {p} damage each.',
  }),
  u('paralegal', 'Paralegal', '📎', 1, 'legal', 'intern', 520, 44, 0.7, 1, 20, 60, {
    name: 'Fine Print',
    kind: 'manaBurn',
    power: 130,
    extra: 40,
    desc: 'Hits the target for {p} damage and drains 40 of its mana.',
  }),
  u('helpdesk', 'Helpdesk Tech', '🔌', 1, 'eng', 'manager', 720, 38, 0.6, 1, 35, 70, {
    name: 'Have You Tried Rebooting?',
    kind: 'shieldSelf',
    power: 260,
    desc: 'Shields itself for {p}.',
  }),
  u('facilities', 'Facilities Lead', '🪑', 1, 'hr', 'architect', 620, 42, 0.65, 1, 25, 80, {
    name: 'Ergonomic Upgrade',
    kind: 'shieldAllies',
    power: 120,
    desc: 'Shields itself and adjacent allies for {p}.',
  }),

  // ── Cost 2 ──────────────────────────────────────────────────────────────
  u('scrum_master', 'Scrum Master', '🗂️', 2, 'eng', 'architect', 660, 52, 0.7, 1, 25, 80, {
    name: 'Daily Stand-up',
    kind: 'buffAs',
    power: 30,
    desc: 'Allies within 2 tiles attack {p}% faster for the rest of the fight.',
  }),
  u('account_exec', 'Account Executive', '💼', 2, 'sales', 'consultant', 640, 64, 0.8, 1, 20, 60, {
    name: 'Close the Deal',
    kind: 'execute',
    power: 220,
    desc: 'Hits the target for {p} damage, doubled if it is below 40% health.',
  }),
  u('recruiter', 'Recruiter', '🤝', 2, 'hr', 'consultant', 620, 58, 0.75, 1, 20, 70, {
    name: 'Headhunt',
    kind: 'drain',
    power: 200,
    desc: 'Hits the target for {p} damage and heals itself as much.',
  }),
  u('brand_designer', 'Brand Designer', '🎨', 2, 'mkt', 'analyst', 520, 56, 0.7, 3, 15, 70, {
    name: 'Rebrand',
    kind: 'splash',
    power: 170,
    desc: 'Hits the target and enemies next to it for {p} damage.',
  }),
  u('qa_engineer', 'QA Engineer', '🧪', 2, 'eng', 'qa', 560, 54, 0.75, 3, 15, 80, {
    name: 'Regression Suite',
    kind: 'line',
    power: 200,
    desc: "Hits every enemy in the target's column for {p} damage.",
  }),
  u('accountant', 'Accountant', '🧮', 2, 'fin', 'manager', 860, 44, 0.6, 1, 40, 80, {
    name: 'Tax Shelter',
    kind: 'shieldSelf',
    power: 450,
    desc: 'Shields itself for {p}.',
  }),
  u('compliance', 'Compliance Officer', '📋', 2, 'legal', 'qa', 640, 50, 0.7, 2, 25, 80, {
    name: 'Policy Violation',
    kind: 'stun',
    power: 150,
    extra: 20,
    desc: 'Hits the target for {p} damage and stuns it for 2s.',
  }),

  // ── Cost 3 ──────────────────────────────────────────────────────────────
  u('tech_lead', 'Tech Lead', '🧭', 3, 'eng', 'architect', 800, 66, 0.75, 1, 30, 80, {
    name: 'Code Review',
    kind: 'splash',
    power: 250,
    desc: 'Hits the target and enemies next to it for {p} damage.',
  }),
  u('sales_manager', 'Sales Manager', '📈', 3, 'sales', 'manager', 1000, 56, 0.65, 1, 45, 90, {
    name: 'Quarterly Targets',
    kind: 'buffAtk',
    power: 30,
    desc: 'Allies within 2 tiles gain {p}% attack for the rest of the fight.',
  }),
  u('hrbp', 'HR Partner', '💐', 3, 'hr', 'analyst', 660, 58, 0.7, 3, 15, 70, {
    name: 'Wellness Check',
    kind: 'heal',
    power: 340,
    extra: 2,
    desc: 'Heals the 2 most hurt allies for {p}.',
  }),
  u('growth_hacker', 'Growth Hacker', '🚀', 3, 'mkt', 'consultant', 700, 70, 0.85, 1, 25, 70, {
    name: 'A/B Test',
    kind: 'multi',
    power: 150,
    extra: 4,
    desc: 'Hits 4 random enemies for {p} damage each.',
  }),
  u('controller', 'Controller', '🧊', 3, 'fin', 'analyst', 680, 66, 0.7, 3, 15, 80, {
    name: 'Budget Freeze',
    kind: 'freeze',
    power: 150,
    extra: 15,
    desc: 'Hits the target and enemies next to it for {p} damage and stuns them for 1.5s.',
  }),
  u('counsel', 'Corporate Counsel', '⚖️', 3, 'legal', 'manager', 900, 54, 0.65, 1, 45, 90, {
    name: 'Objection!',
    kind: 'stunAround',
    power: 130,
    extra: 20,
    desc: 'Hits adjacent enemies for {p} damage and stuns them for 2s.',
  }),

  // ── Cost 4 ──────────────────────────────────────────────────────────────
  u('principal_eng', 'Principal Engineer', '🧠', 4, 'eng', 'analyst', 780, 86, 0.8, 3, 20, 90, {
    name: 'Deploy to Prod',
    kind: 'row',
    power: 340,
    desc: "Hits every enemy in the target's row for {p} damage.",
  }),
  u('vp_sales', 'VP of Sales', '🏆', 4, 'sales', 'architect', 960, 80, 0.75, 1, 35, 90, {
    name: 'Record Quarter',
    kind: 'rally',
    power: 40,
    desc: 'Allies within 2 tiles gain {p}% attack; earns 1 gold (once per fight).',
  }),
  u('head_people', 'Head of People', '🫶', 4, 'hr', 'architect', 900, 66, 0.7, 2, 30, 100, {
    name: 'Team Offsite',
    kind: 'teamwide',
    power: 250,
    extra: 15,
    desc: 'Heals every ally for {p} and gives them 15% attack.',
  }),
  u('creative_dir', 'Creative Director', '🎬', 4, 'mkt', 'architect', 820, 78, 0.75, 2, 25, 90, {
    name: 'Campaign Launch',
    kind: 'splash',
    power: 240,
    extra: 2,
    desc: 'Hits the target and every enemy within 2 tiles of it for {p} damage.',
  }),
  u('patent_atty', 'Patent Attorney', '🔏', 4, 'legal', 'analyst', 740, 84, 0.75, 3, 20, 90, {
    name: 'Cease & Desist',
    kind: 'snipe',
    power: 380,
    extra: 20,
    desc: 'Hits the enemy with the highest attack for {p} damage and stuns it for 2s.',
  }),

  // ── Cost 5 ──────────────────────────────────────────────────────────────
  u('cto', 'The CTO', '🦾', 5, 'eng', 'consultant', 920, 95, 0.9, 1, 35, 100, {
    name: 'Rewrite Everything',
    kind: 'allEnemies',
    power: 230,
    desc: 'Hits every enemy for {p} damage.',
  }),
  u('cfo', 'The CFO', '🏦', 5, 'fin', 'architect', 1080, 90, 0.8, 2, 40, 100, {
    name: 'Hostile Takeover',
    kind: 'pctAll',
    power: 18,
    desc: 'Every enemy loses {p}% of its max health.',
  }),
  u('ceo', 'The CEO', '👑', 5, 'mkt', 'manager', 1150, 80, 0.75, 1, 45, 110, {
    name: 'All-Hands Meeting',
    kind: 'teamwide',
    power: 280,
    extra: 20,
    desc: 'Heals every ally for {p} and gives them 20% attack.',
  }),
];

/** Summoned by the Intern trait. Not in the shop. */
export const TEMP: UnitDef = u('temp', 'Temp', '🧃', 1, 'hr', 'intern', 420, 36, 0.7, 1, 15, 9999, {
  name: 'Just Here for the Summer',
  kind: 'nuke',
  power: 0,
  desc: 'No ability.',
});

export const UNIT_BY_ID: Readonly<Record<string, UnitDef>> = Object.fromEntries(
  UNITS.map((d) => [d.id, d]),
);

export const TRAITS: readonly TraitDef[] = [
  {
    id: 'eng',
    name: 'Engineering',
    kind: 'dept',
    color: '#4c9aff',
    thresholds: [2, 4, 6],
    effects: [
      'Engineers attack 15% faster',
      'Engineers attack 35% faster',
      'Engineers attack 60% faster',
    ],
    blurb: 'Ship it. Engineers attack faster.',
  },
  {
    id: 'sales',
    name: 'Sales',
    kind: 'dept',
    color: '#ffb02e',
    thresholds: [2, 4],
    effects: ['+1 gold after every fight', '+3 gold after every fight, Sales deal 20% more damage'],
    blurb: 'Commission. Extra gold after every fight, win or lose.',
  },
  {
    id: 'fin',
    name: 'Finance',
    kind: 'dept',
    color: '#2ec27e',
    thresholds: [2, 4],
    effects: [
      'Finance units gain 4% attack per hit (max 15 stacks)',
      'Finance units gain 8% attack per hit (max 15 stacks)',
    ],
    blurb: 'Compound interest. Finance units get stronger with every hit.',
  },
  {
    id: 'hr',
    name: 'HR',
    kind: 'dept',
    color: '#ff7eb6',
    thresholds: [2, 4],
    effects: ['Every 3s all allies heal 3% max health', 'Every 3s all allies heal 6% max health'],
    blurb: 'Wellness program. The whole team regenerates.',
  },
  {
    id: 'mkt',
    name: 'Marketing',
    kind: 'dept',
    color: '#b07cff',
    thresholds: [2, 4],
    effects: ['All allies start with 15 mana', 'All allies start with 40 mana'],
    blurb: 'Hype. Everyone starts the fight with mana.',
  },
  {
    id: 'legal',
    name: 'Legal',
    kind: 'dept',
    color: '#9aa5b1',
    thresholds: [2, 4],
    effects: ['Enemy abilities cost 20% more mana', 'Enemy abilities cost 40% more mana'],
    blurb: 'Red tape. Enemy abilities take longer to charge.',
  },
  {
    id: 'intern',
    name: 'Intern',
    kind: 'role',
    color: '#7bdcb5',
    thresholds: [2, 4],
    effects: [
      'Summon 1 Temp at the start of the fight',
      'Summon 3 tougher Temps at the start of the fight',
    ],
    blurb: 'Headcount. Interns bring Temps along.',
  },
  {
    id: 'architect',
    name: 'Architect',
    kind: 'role',
    color: '#00b8d9',
    thresholds: [2, 4],
    effects: [
      'Allies next to an Architect gain 15% attack and 10 armor',
      'Allies next to an Architect gain 30% attack and 25 armor',
    ],
    blurb: 'Blueprints. Buffs the allies placed next to them; positioning matters.',
  },
  {
    id: 'qa',
    name: 'QA',
    kind: 'role',
    color: '#ff5630',
    thresholds: [2, 3],
    effects: ['Attacks shred 6 armor (stacks 6 times)', 'Attacks shred 12 armor (stacks 6 times)'],
    blurb: 'Bug reports. QA attacks strip enemy armor.',
  },
  {
    id: 'manager',
    name: 'Manager',
    kind: 'role',
    color: '#c9a227',
    thresholds: [2, 4],
    effects: ['Managers gain 15% health and 8 armor', 'Managers gain 40% health and 20 armor'],
    blurb: 'Middle management. Sturdy frontliners.',
  },
  {
    id: 'consultant',
    name: 'Consultant',
    kind: 'role',
    color: '#e5484d',
    thresholds: [2, 4],
    effects: [
      'Consultants leap to the enemy back line and gain 15% crit chance',
      'Consultants leap to the enemy back line and gain 35% crit chance',
    ],
    blurb: 'Parachuted in. Consultants dive the back line.',
  },
  {
    id: 'analyst',
    name: 'Analyst',
    kind: 'role',
    color: '#3dd68c',
    thresholds: [2, 4],
    effects: ['Analysts deal 20% more damage', 'Analysts deal 45% more damage'],
    blurb: 'Data-driven. Ranged damage dealers.',
  },
];

export const TRAIT_BY_ID: Readonly<Record<TraitId, TraitDef>> = Object.fromEntries(
  TRAITS.map((t) => [t.id, t]),
) as Record<TraitId, TraitDef>;

export const DEPT_COLORS: Record<Dept, string> = {
  eng: '#4c9aff',
  sales: '#ffb02e',
  fin: '#2ec27e',
  hr: '#ff7eb6',
  mkt: '#b07cff',
  legal: '#9aa5b1',
};

/** Health/attack multiplier per star, and ability power multiplier per star. */
export const STAR_STAT = [0, 1, 1.8, 3.24];
export const STAR_POWER = [0, 1, 1.7, 2.9];

export function abilityText(def: UnitDef, star = 1): string {
  return def.ability.desc.replace('{p}', String(Math.round(abilityPower(def, star))));
}

/** Percent-based abilities scale more gently with stars than flat ones. */
export function abilityPower(def: UnitDef, star: number): number {
  const k = def.ability.kind;
  if (k === 'pctAll' || k === 'buffAtk' || k === 'buffAs' || k === 'rally') {
    return def.ability.power * (star === 1 ? 1 : star === 2 ? 1.4 : 1.9);
  }
  return def.ability.power * STAR_POWER[star];
}
