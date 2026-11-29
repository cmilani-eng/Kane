/**
 * Ragdoll Physics — which message each tool, goal and setting uses. The keys are built from the
 * ids, and TypeScript checks that every one of them is really in the catalogue.
 *
 * Called by: ragdollHud.ts, ragdollPanels.ts, RagdollPhysicsScene.ts
 */
import type { MessageKey } from '../../i18n';
import type { GoalId, GravityId, ItemId, Tool } from './ragdollRules';

/** The objects that have to be unlocked, each with a line about it. */
export type PricedItem = Exclude<ItemId, 'dummy' | 'ball' | 'crate' | 'trampoline' | 'plank' | 'domino'>;

export const toolKey = (tool: Tool): MessageKey => `ragdoll.tool.${tool}`;
export const hintKey = (tool: Tool): MessageKey => `ragdoll.hint.${tool}`;
export const aboutKey = (item: PricedItem): MessageKey => `ragdoll.about.${item}`;
export const gravityKey = (gravity: GravityId): MessageKey => `ragdoll.gravity.${gravity}`;
export const goalNameKey = (goal: GoalId): MessageKey => `ragdoll.goal.${goal}.name`;
export const goalWhatKey = (goal: GoalId): MessageKey => `ragdoll.goal.${goal}.what`;
