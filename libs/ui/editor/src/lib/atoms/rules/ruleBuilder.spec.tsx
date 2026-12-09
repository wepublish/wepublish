import { createTheme, ThemeProvider } from '@mui/material';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';

import { RuleBuilder, RuleFieldDefinition } from './ruleBuilder';
import {
  idCodec,
  relatedIdsCodec,
  RuleGroup,
  rulesToWhere,
  whereToRules,
} from './rules';

const theme = createTheme({ cssVariables: true });

const textPicker: RuleFieldDefinition['renderValues'] = ({
  values,
  label,
  onChange,
}) => (
  <input
    aria-label={label}
    value={values.join(',')}
    onChange={event => onChange(event.target.value.split(',').filter(Boolean))}
  />
);

const fields: RuleFieldDefinition[] = [
  {
    ...relatedIdsCodec('tags'),
    label: 'Tags',
    operatorLabels: { some: 'has any of', none: 'has none of' },
    renderValues: textPicker,
  },
  {
    ...idCodec('id'),
    label: 'Article',
    operatorLabels: { in: 'is one of', notIn: 'is not one of' },
    renderValues: textPicker,
  },
];

let latest: RuleGroup;

function Harness({ where, maxDepth }: { where?: object; maxDepth?: number }) {
  const [value, setValue] = useState(() => whereToRules(where, fields));

  return (
    <ThemeProvider theme={theme}>
      <RuleBuilder
        value={value}
        fields={fields}
        maxDepth={maxDepth}
        onChange={next => {
          latest = next;
          setValue(next);
        }}
      />
    </ThemeProvider>
  );
}

const written = () => rulesToWhere(latest, fields);

const choose = (combobox: HTMLElement, option: string) => {
  fireEvent.mouseDown(combobox);
  fireEvent.click(screen.getByRole('option', { name: option }));
};

describe('RuleBuilder', () => {
  it('names the outer group after the label it is given', () => {
    render(
      <ThemeProvider theme={theme}>
        <span id="rules-label">Additional rules</span>
        <RuleBuilder
          aria-labelledby="rules-label"
          value={whereToRules(null, fields)}
          fields={fields}
          onChange={vi.fn()}
        />
      </ThemeProvider>
    );

    expect(
      screen.getByRole('group', { name: 'Additional rules' })
    ).toBeInTheDocument();
  });

  it('shows the rules it is given', () => {
    render(
      <Harness
        where={{
          OR: [
            { tags: { some: { id: { in: ['a'] } } } },
            { id: { notIn: ['x'] } },
          ],
        }}
      />
    );

    expect(
      screen.getByRole('combobox', { name: 'ruleBuilder.combinator' })
    ).toHaveTextContent('ruleBuilder.anyOf');

    const [tags, ids] = screen.getAllByRole('group', {
      name: 'ruleBuilder.condition',
    });

    expect(
      within(tags).getByRole('combobox', { name: 'ruleBuilder.field' })
    ).toHaveTextContent('Tags');
    expect(
      within(tags).getByRole('combobox', { name: 'ruleBuilder.operator' })
    ).toHaveTextContent('has any of');
    expect(
      within(tags).getByRole('textbox', { name: 'ruleBuilder.values' })
    ).toHaveValue('a');
    expect(
      within(ids).getByRole('combobox', { name: 'ruleBuilder.operator' })
    ).toHaveTextContent('is not one of');
  });

  it('adds a condition with the first field and operator', () => {
    render(<Harness />);

    fireEvent.click(
      screen.getByRole('button', { name: 'ruleBuilder.addCondition' })
    );
    fireEvent.change(
      screen.getByRole('textbox', { name: 'ruleBuilder.values' }),
      { target: { value: 'a,b' } }
    );

    expect(written()).toEqual({ tags: { some: { id: { in: ['a', 'b'] } } } });
  });

  it('changes how the conditions of a group combine', () => {
    render(
      <Harness
        where={{
          AND: [
            { tags: { some: { id: { in: ['a'] } } } },
            { id: { in: ['x'] } },
          ],
        }}
      />
    );

    choose(
      screen.getByRole('combobox', { name: 'ruleBuilder.combinator' }),
      'ruleBuilder.noneOf'
    );

    expect(written()).toEqual({
      NOT: [{ tags: { some: { id: { in: ['a'] } } } }, { id: { in: ['x'] } }],
    });
  });

  it('changes the operator of a condition', () => {
    render(<Harness where={{ tags: { some: { id: { in: ['a'] } } } }} />);

    choose(
      screen.getByRole('combobox', { name: 'ruleBuilder.operator' }),
      'has none of'
    );

    expect(written()).toEqual({ tags: { none: { id: { in: ['a'] } } } });
  });

  it('starts a condition over when its field changes', () => {
    render(<Harness where={{ tags: { some: { id: { in: ['a'] } } } }} />);

    choose(
      screen.getByRole('combobox', { name: 'ruleBuilder.field' }),
      'Article'
    );

    expect(
      screen.getByRole('combobox', { name: 'ruleBuilder.operator' })
    ).toHaveTextContent('is one of');
    expect(
      screen.getByRole('textbox', { name: 'ruleBuilder.values' })
    ).toHaveValue('');
  });

  it('removes a condition', () => {
    render(
      <Harness
        where={{
          AND: [
            { tags: { some: { id: { in: ['a'] } } } },
            { id: { in: ['x'] } },
          ],
        }}
      />
    );

    fireEvent.click(
      screen.getAllByRole('button', { name: 'ruleBuilder.removeCondition' })[0]
    );

    expect(written()).toEqual({ id: { in: ['x'] } });
  });

  it('nests groups, but not deeper than allowed', () => {
    render(<Harness maxDepth={2} />);

    fireEvent.click(
      screen.getByRole('button', { name: 'ruleBuilder.addGroup' })
    );

    const nested = screen.getAllByRole('group', {
      name: 'ruleBuilder.group',
    })[1];

    expect(
      within(nested).queryByRole('button', { name: 'ruleBuilder.addGroup' })
    ).not.toBeInTheDocument();

    choose(
      within(nested).getByRole('combobox', { name: 'ruleBuilder.combinator' }),
      'ruleBuilder.noneOf'
    );
    fireEvent.change(
      within(nested).getByRole('textbox', { name: 'ruleBuilder.values' }),
      { target: { value: 'a' } }
    );

    expect(written()).toEqual({
      NOT: [{ tags: { some: { id: { in: ['a'] } } } }],
    });

    fireEvent.click(
      within(nested).getByRole('button', { name: 'ruleBuilder.removeGroup' })
    );

    expect(written()).toBeNull();
  });
});
