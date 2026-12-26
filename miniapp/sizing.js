/* =============================================
   PHOENIX ELECTRIC — GENERATOR SIZING RULES
   The same rules the app has always used, moved out of app.js so they can be
   tested. This is an estimate. A licensed electrician must confirm the size.

   MISSING, never guessed: rules for altitude, natural gas or propane, motor
   starting power, service panel size, and any load above the largest unit
   below. The screen tells the customer these are not counted.
   ============================================= */

// ── Generac Product Database (from your pricebook) ──
const GENERATORS = [
  { code: 'GEN_7KW',  model: '7kW Guardian',  kw: 7,  list: 5988.19, labor: 16 },
  { code: 'GEN_10KW', model: '10kW Guardian', kw: 10, list: 6688.19, labor: 16 },
  { code: 'GEN_14KW', model: '14kW Guardian', kw: 14, list: 8399.22, labor: 18 },
  { code: 'GEN_16KW', model: '16kW Guardian', kw: 16, list: 9099.22, labor: 18 },
  { code: 'GEN_20KW', model: '20kW Guardian', kw: 20, list: 10460.24, labor: 20 },
  { code: 'GEN_22KW', model: '22kW Guardian', kw: 22, list: 11510.24, labor: 20 },
  { code: 'GEN_24KW', model: '24kW Guardian', kw: 24, list: 12696.26, labor: 22 }
];

const INSTALL_PACKAGE = [
  { code: 'GEN_XFER_200', name: '200A Transfer Switch', list: 1800.37 },
  { code: 'GEN_PAD',      name: 'Composite Generator Pad', list: 684.82 },
  { code: 'GEN_ELEC_HOOK', name: 'Electrical Hookup Package', list: 1171.30 },
  { code: 'GEN_GAS_LINE', name: 'Gas Line Coordination', list: 700.00 },
  { code: 'GEN_PERMIT',   name: 'Generator Permit', list: 490.00 },
  { code: 'GEN_STARTUP',  name: 'Startup & Commissioning', list: 272.05 }
];

const COVERAGE = {
  essential: { name: 'Essentials Only', multiplier: 0.75 },
  managed: { name: 'Managed Whole Home', multiplier: 1.0 },
  full: { name: 'Full Whole Home', multiplier: 1.25 }
};
const BASE_WATTS_PER_SQFT = 0.5;

/**
 * @param {{sqft: number, watts: number[], coverage: string}} input
 * @returns the load and the smallest unit that covers it. `recommended` is null
 *   and `exceedsTool` true when no unit in the list is big enough.
 */
function sizeGenerator({ sqft, watts, coverage }) {
  const picked = watts.reduce((sum, value) => sum + value, 0);
  const base = Math.round((sqft || 0) * BASE_WATTS_PER_SQFT);
  const adjusted = Math.round((picked + base) * COVERAGE[coverage].multiplier);
  const requiredKW = Math.ceil(adjusted / 1000);
  const index = GENERATORS.findIndex((unit) => unit.kw >= requiredKW);
  return {
    watts: adjusted,
    requiredKW,
    recommended: GENERATORS[index] || null,
    alternative: index === -1 ? null : GENERATORS[index + 1] || GENERATORS[index - 1],
    exceedsTool: index === -1
  };
}
