import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkRulesOfHooks } from '../scripts/check-hooks.mjs';

test.describe('React Rules of Hooks Guard (Error #310 Prevention)', () => {
  test('all frontend components and custom hooks obey Rules of Hooks', () => {
    const violations = checkRulesOfHooks();
    const formatted = violations
      .map((v) => `${v.file}:${v.line}:${v.column} - ${v.hook} in ${v.component}: ${v.reason}`)
      .join('\n');
    expect(violations, `React Error #310 violations found:\n${formatted}`).toEqual([]);
  });

  test('checker catches hooks after early returns and conditional hooks', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'grimcircle-hooks-test-'));
    try {
      const samplePath = path.join(tmpDir, 'BadComponent.tsx');
      fs.writeFileSync(
        samplePath,
        `import React, { useEffect, useState } from 'react';
export function BadComponent({ ready }: { ready: boolean }) {
  const [count, setCount] = useState(0);
  if (ready) {
    useEffect(() => {}, []);
  }
  if (!ready) {
    return null;
  }
  useEffect(() => {
    setCount((c) => c + 1);
  }, []);
  return <div>{count}</div>;
}
`,
        'utf8'
      );

      const violations = checkRulesOfHooks(tmpDir);
      expect(violations.length).toBe(2);
      expect(violations[0].reason).toContain('called conditionally');
      expect(violations[1].reason).toContain('called after early return');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
