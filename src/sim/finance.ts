// Financial simulation helpers shared by the player actions and AI operators.
// Player creative mode makes only the PLAYER's own investments free; AI competitors
// always pay from their own cash.

import type { Operator, WorldState } from './types';

/** True when this operator has to pay real cash for an investment. */
export function operatorPays(world: WorldState, op: Operator): boolean {
  return !(op.isPlayer && world.settings.creativeMode);
}

export function payExpense(op: Operator, amount: number): void {
  if (amount > 0) op.cash -= amount;
}

export function receiveIncome(op: Operator, amount: number): void {
  if (amount > 0) op.cash += amount;
}

/** Check that an operator can pay `cost`. Player creative mode always passes. */
export function canAfford(world: WorldState, op: Operator, cost: number): boolean {
  if (!operatorPays(world, op)) return true;
  return op.cash >= cost;
}
