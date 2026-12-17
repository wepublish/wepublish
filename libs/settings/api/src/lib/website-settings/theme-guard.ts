import { BadRequestException } from '@nestjs/common';

const HEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

const COLOR_GROUPS = [
  'primary',
  'secondary',
  'accent',
  'info',
  'success',
  'warning',
  'error',
  'background',
  'text',
];

const PALETTE_KEYS = [...COLOR_GROUPS, 'divider'];

const OUTSIDE_STYLE = /[<{};]/;

const MAX_DEPTH = 2;

const SEND =
  'Send palette and typography as websiteSettings { theme } returns them, with your change; colors as #hex, e.g. "#006400".';

const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

const refuse = (message: string): never => {
  throw new BadRequestException(`${message} ${SEND}`);
};

function checkColor(value: unknown, path: string) {
  if (value !== null && (typeof value !== 'string' || !HEX.test(value))) {
    refuse(
      `${path}: ${JSON.stringify(value)} is not a color the website can read.`
    );
  }
}

function checkPalette(palette: Record<string, unknown>) {
  for (const [key, value] of Object.entries(palette)) {
    const path = `theme.palette.${key}`;

    if (!PALETTE_KEYS.includes(key)) {
      refuse(
        `${JSON.stringify(key)} is not a color of the theme. Colors: ${PALETTE_KEYS.join(', ')}.`
      );
    }

    if (key === 'divider') {
      checkColor(value, path);
      continue;
    }

    if (!isObject(value)) {
      refuse(`${path} must be an object such as {"main": "#006400"}.`);
    }

    for (const [name, color] of Object.entries(value as object)) {
      if (OUTSIDE_STYLE.test(name)) {
        refuse(`${path}: <, {, } and ; may not be in the theme.`);
      }

      checkColor(color, `${path}.${name}`);
    }
  }
}

function checkTypography(typography: Record<string, unknown>) {
  const pending: [unknown, string, number][] = [];
  const outside = (path: string) =>
    refuse(`${path}: <, {, } and ; may not be in the theme.`);

  for (const [key, value] of Object.entries(typography)) {
    const path = `theme.typography.${key}`;

    if (OUTSIDE_STYLE.test(key)) {
      outside('theme.typography');
    }

    if (!isObject(value)) {
      refuse(`${path} must be an object such as {"fontSize": "2rem"}.`);
    }

    pending.push([value, path, 1]);
  }

  while (pending.length) {
    const [value, path, depth] = pending.pop() as [unknown, string, number];

    if (typeof value === 'string' && OUTSIDE_STYLE.test(value)) {
      outside(path);
    }

    if (!value || typeof value !== 'object') {
      continue;
    }

    if (depth > MAX_DEPTH) {
      refuse(`${path} is nested too deeply.`);
    }

    for (const [key, item] of Object.entries(value)) {
      if (OUTSIDE_STYLE.test(key)) {
        outside(path);
      }

      pending.push([item, `${path}.${key}`, depth + 1]);
    }
  }
}

export function assertTheme(theme: unknown) {
  if (
    !isObject(theme) ||
    Object.keys(theme).sort().join() !== 'palette,typography' ||
    !isObject(theme['palette']) ||
    !isObject(theme['typography'])
  ) {
    refuse('The theme needs exactly palette and typography, both objects.');
  }

  const { palette, typography } = theme as Record<
    'palette' | 'typography',
    Record<string, unknown>
  >;

  checkPalette(palette);
  checkTypography(typography);
}
