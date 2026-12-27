import styled from '@emotion/styled';

export const RuleListWrapper = styled.div`
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
`;

export const RuleListItems = styled.ul`
  display: grid;
  gap: ${({ theme }) => theme.spacing(1.5)};
  max-width: 110ch;
  margin: 0;
  padding: 0;
  list-style: none;
`;

export const RuleListItem = styled.li`
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: ${({ theme }) => theme.spacing(2)};
  padding: ${({ theme }) => theme.spacing(1.5, 2)};
  border: 1px solid ${({ theme }) => theme.vars.palette.divider};
  border-radius: ${({ theme }) => theme.shape.borderRadius}px;
  background-color: ${({ theme }) => theme.vars.palette.background.paper};

  &[data-inactive] > :first-of-type {
    opacity: 0.6;
  }
`;

export const RuleListBody = styled.div`
  display: grid;
  gap: ${({ theme }) => theme.spacing(0.75)};
  min-width: 0;
`;

export const RuleListText = styled.p`
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
`;

export const RuleListMeta = styled.p`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing(0.5, 2)};
  margin: 0;
  font-size: 0.75rem;
  color: ${({ theme }) => theme.vars.palette.text.secondary};
`;

export const RuleListSource = styled.p`
  margin: 0;
  padding-left: ${({ theme }) => theme.spacing(1.5)};
  border-left: 2px solid ${({ theme }) => theme.vars.palette.divider};
  font-size: 0.8125rem;
  color: ${({ theme }) => theme.vars.palette.text.secondary};
  overflow-wrap: anywhere;

  q {
    quotes: '«' '»';
    font-style: italic;
  }
`;

export const RuleListActions = styled.div`
  display: flex;
  align-items: center;
  flex-shrink: 0;
  gap: ${({ theme }) => theme.spacing(0.5)};
`;
