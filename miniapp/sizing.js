/* =============================================
   PHOENIX ELECTRIC — GENERATOR SIZING RULES
   This is an estimate. A licensed electrician must confirm the size.

   Every rule here takes the larger answer:
   - No coverage choice makes the load smaller than the items the customer picked.
   - A home counts as the top of the range the customer picked. "I don't know" counts as
     the largest size here, and a home over 4,500 sq ft gets no size, only an electrician.
   - A home counts for at least MIN_WATTS_PER_SQFT, however few items are picked.
   - The unit is never smaller than SMALLEST_KW_FOR_LOAD allows.
   The last two come from size_generator in the Phoenix runtime's
   pricing_engine.py, so the app never suggests less than the office system does.

   - When the load comes close to what a unit is rated for, no model or price is shown: an
     electrician sizes it. "Close" is ROOM_BELOW_RATING, the one setting for this.

   NOT COUNTED, never guessed: altitude, natural gas or propane, the extra power motors need
   to start, service panel size, and any load above the largest unit below. Altitude always
   applies in Colorado. The screen tells the customer these are not counted and that an
   electrician confirms the size.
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

// The names say what the sum does. None of them is a whole-home size: only picked items are counted.
// `essential` is an older name for the same sum as `managed`; the screen no longer offers it.
const COVERAGE = {
  essential: { name: 'The items I picked', multiplier: 1.0 },
  managed: { name: 'The items I picked', multiplier: 1.0 },
  full: { name: 'The items I picked, plus 25% room', multiplier: 1.25 }
};
const HOME_SIZES = {
  under_1500: { sqft: 1500, shown: 'counted as 1,500 sq ft' },
  '1500_2500': { sqft: 2500, shown: 'counted as 2,500 sq ft' },
  '2500_3500': { sqft: 3500, shown: 'counted as 3,500 sq ft' },
  '3500_4500': { sqft: 4500, shown: 'counted as 4,500 sq ft' },
  // The least such a home can be. The office gets the choice itself too.
  over_4500: { sqft: 4501, shown: 'over 4,500 sq ft', electricianOnly: true },
  unknown: {
    sqft: 4500,
    shown: "you are not sure of your home's size, so we counted 4,500 sq ft, the largest we size here. If it is bigger, an electrician must size it"
  }
};
// How much of a unit's rating must stay unused before the app names that unit. With less room
// than this the customer gets no model and no price, and an electrician sizes it.
// ⚠️ A LICENSED ELECTRICIAN MUST CONFIRM THIS NUMBER. It is a cautious placeholder, not an
// electrical finding: nothing here knows what altitude, fuel or motor starting take away.
const ROOM_BELOW_RATING = 0.20;
const BASE_WATTS_PER_SQFT = 0.5;
const MIN_WATTS_PER_SQFT = 1.5;
// Loads below `under` watts need at least `kw`. The runtime's largest unit, 26 kW, is
// not in the list above, so those loads get no suggestion.
const SMALLEST_KW_FOR_LOAD = [
  { under: 8000, kw: 14 },
  { under: 14000, kw: 18 },
  { under: 22000, kw: 22 },
  { under: Infinity, kw: 26 }
];

/**
 * @param {{homeSize: string, watts: number[], coverage: string}} input
 * @returns null when no item or no home size was picked: either alone says nothing useful.
 *   Otherwise the load and the unit to suggest. `recommended` is null and
 *   `exceedsTool` true when no unit in the list is big enough, when
 *   `electricianOnly` says the home is too big for this tool, or when `closeToRating`
 *   says the load leaves less than ROOM_BELOW_RATING of the nearest unit unused.
 */
function sizeGenerator({ homeSize, watts, coverage }) {
  if (watts.length === 0 || !Object.hasOwn(HOME_SIZES, homeSize || '')) return null;
  const { sqft, electricianOnly = false } = HOME_SIZES[homeSize];
  const picked = watts.reduce((sum, value) => sum + value, 0);
  const base = Math.round(sqft * BASE_WATTS_PER_SQFT);
  const adjusted = Math.max(
    Math.round((picked + base) * COVERAGE[coverage].multiplier),
    Math.round(sqft * MIN_WATTS_PER_SQFT)
  );
  if (electricianOnly) {
    return {
      sqft, pickedWatts: picked, watts: adjusted, requiredKW: null, recommended: null, alternative: null, exceedsTool: true, electricianOnly, closeToRating: false
    };
  }
  const requiredKW = Math.max(
    Math.ceil(adjusted / 1000),
    SMALLEST_KW_FOR_LOAD.find((band) => adjusted < band.under).kw
  );
  const index = GENERATORS.findIndex((unit) => unit.kw >= requiredKW);
  const nearest = GENERATORS[index];
  if (nearest && adjusted > nearest.kw * 1000 * (1 - ROOM_BELOW_RATING)) {
    return {
      sqft, pickedWatts: picked, watts: adjusted, requiredKW, recommended: null, alternative: null, exceedsTool: true, electricianOnly, closeToRating: true
    };
  }
  return {
    sqft,
    pickedWatts: picked,
    watts: adjusted,
    requiredKW,
    recommended: GENERATORS[index] || null,
    alternative: index === -1 ? null : GENERATORS[index + 1] || null,
    exceedsTool: index === -1,
    electricianOnly,
    closeToRating: false
  };
}
