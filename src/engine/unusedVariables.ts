import type { Project, Variable } from '../schema/types';
import { variableOwner } from '../shared/variableLabel';

// Author variables that nothing in the course uses (Storyline's "Delete
// unused variables"). Deliberately cautious: a variable counts as used if
// its id appears anywhere outside the variable list (triggers, conditions,
// widgets) or its name appears as a whole word in any text or code (%Name%
// references, GetVar("Name"), forge.getVariable('Name')). Block-made
// variables are never offered; they go with their block.
export function unusedVariables(project: Project): Variable[] {
  const rest = JSON.stringify({ ...project, variables: [] });
  const wordIn = (name: string) => new RegExp(`(^|[^A-Za-z0-9_])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^A-Za-z0-9_])`).test(rest);
  return project.variables.filter((v) => !variableOwner(project, v) && !rest.includes(`"${v.id}"`) && !wordIn(v.name));
}
