import { Injectable, Scope } from '@nestjs/common';
import { DataLoaderService } from '@wepublish/utils/api';
import { PrintIssueStartService } from '../print-issue-start.service';
import {
  firstPrintIssueOf,
  FirstPrintIssueRef,
  FirstPrintIssueView,
} from './first-print-issue';

const AFTER = '|after';

export const firstPrintIssueKey = ({ id, after }: FirstPrintIssueRef) =>
  after ? `${id}${AFTER}` : id;

/** Per stored «Abo-Start»: one read of the issues per page of subscriptions. */
@Injectable({ scope: Scope.REQUEST })
export class FirstPrintIssueDataloader extends DataLoaderService<FirstPrintIssueView> {
  constructor(private start: PrintIssueStartService) {
    super();
  }

  protected async loadByKeys(keys: string[]) {
    const issues = await this.start.issues();

    return keys.map(key => {
      const after = key.endsWith(AFTER);

      return firstPrintIssueOf(
        { id: after ? key.slice(0, -AFTER.length) : key, after },
        issues
      );
    });
  }
}
