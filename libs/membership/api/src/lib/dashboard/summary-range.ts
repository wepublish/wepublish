import { BadRequestException } from '@nestjs/common';
import {
  addMonths,
  eachMonthOfInterval,
  endOfMonth,
  format,
  min,
} from 'date-fns';

const MAX_SUMMARY_MONTHS = 36;

export interface SummaryMonth {
  month: string;
  end: Date;
}

export const monthOf = (date: Date) => format(date, 'yyyy-MM');

export const assertSummaryRange = (start: Date, end: Date) => {
  if (end > addMonths(start, MAX_SUMMARY_MONTHS)) {
    throw new BadRequestException(
      `The range from start to end is longer than ${MAX_SUMMARY_MONTHS} months. Choose a shorter range, or split it into several calls.`
    );
  }
};

export const monthsOf = (start: Date, end: Date): SummaryMonth[] =>
  end < start ?
    []
  : eachMonthOfInterval({ start, end }).map(month => ({
      month: monthOf(month),
      end: min([endOfMonth(month), end]),
    }));
