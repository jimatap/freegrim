export interface HookViolation {
  file: string;
  line: number;
  column: number;
  component: string;
  hook: string;
  reason: string;
}

export function checkRulesOfHooks(srcDir?: string): HookViolation[];
