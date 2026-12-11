// The measures of the streets layout, in a module of their own so the planner (street-plan.js)
// and the layout (streets.js) can both read them without importing each other.

/** Distance between two road centre lines, width of a road, side of a block. */
export const STREET_PITCH = 20;
export const ROAD_WIDTH = 6;
export const BLOCK = 14;
