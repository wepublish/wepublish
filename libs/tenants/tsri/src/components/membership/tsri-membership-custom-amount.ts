import { createContext } from 'react';

type CustomAmount = {
  open: boolean;
  setOpen: (open: boolean) => void;
};

export const TsriMembershipCustomAmountContext = createContext<CustomAmount>({
  open: false,
  setOpen: () => undefined,
});
