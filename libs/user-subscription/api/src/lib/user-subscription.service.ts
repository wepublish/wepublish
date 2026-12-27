import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import {
  MemberPlan,
  PaymentPeriodicity,
  Prisma,
  PrismaClient,
  Subscription,
  SubscriptionDeactivation,
  SubscriptionDeactivationReason,
  SubscriptionPeriod,
} from '@prisma/client';
import {
  MemberPlanDataloader,
  MemberPlanService,
} from '@wepublish/member-plan/api';
import { formatInTimeZone } from 'date-fns-tz';
import {
  CreateSubscriptionArgs,
  CreateSubscriptionWithConfirmationArgs,
  ExtendSubscriptionArgs,
  FirstPrintIssueChoice,
  FirstPrintIssueInput,
} from './subscription.model';

/**
 * Today in Zurich as a database date (midnight UTC of that calendar day), the
 * way a print issue's ship day is stored. date-fns-tz, not Intl: the API
 * binary has reduced ICU.
 */
const startOfTodayAsDbDate = (now = new Date()) =>
  Date.parse(
    `${formatInTimeZone(now, 'Europe/Zurich', 'yyyy-MM-dd')}T00:00:00.000Z`
  );
import {
  isPaymentMethodRetired,
  PaymentsService,
} from '@wepublish/payment/api';
import {
  calculatePeriodAmount,
  getPeriodPriceRange,
  logger,
} from '@wepublish/utils/api';
import {
  calculateAmountForPeriodicity,
  GoodieService,
  MemberContextService,
  DiscountCodeService,
  SubscriptionService,
} from '@wepublish/membership/api';

export type SubscriptionWithRelations = Subscription & {
  periods: SubscriptionPeriod[];
  deactivation: SubscriptionDeactivation | null;
};

@Injectable()
export class UserSubscriptionService {
  constructor(
    private prisma: PrismaClient,
    private payments: PaymentsService,
    private memberPlanService: MemberPlanService,
    private memberPlanDataloader: MemberPlanDataloader,
    private memberContext: MemberContextService,
    private discountCodeservice: DiscountCodeService,
    private goodieService: GoodieService,
    private subscriptionService: SubscriptionService
  ) {}

  /**
   * «Abo-Start»: the printed issue the subscription starts with. The reader
   * chose the current issue or the next one; the next one is stored itself
   * once staff created it, else as «after the current one». Resolved here
   * from the issue, never from what the browser sends beyond its id; an
   * unknown issue or one not shipped yet means no choice.
   */
  private async firstPrintIssueRef(
    choice: FirstPrintIssueInput | undefined
  ): Promise<{
    firstPrintIssueId: string | null;
    firstPrintIssueAfter: boolean;
  }> {
    const nothing = { firstPrintIssueId: null, firstPrintIssueAfter: false };

    if (!choice) {
      return nothing;
    }

    // The current issue is the latest shipped by today, as the choice offered
    // it (`PrintIssueStartService`). The one before still counts, for a page
    // loaded just before a new issue shipped; an older id would reach back
    // into the supplements of issues long gone out.
    const latestShipped = await this.prisma.printIssue.findMany({
      where: { issueDate: { lte: new Date(startOfTodayAsDbDate()) } },
      orderBy: [{ issueDate: 'desc' }, { number: 'desc' }],
      select: { id: true, number: true, issueDate: true },
      take: 2,
    });
    const issue = latestShipped.find(({ id }) => id === choice.currentIssueId);

    if (!issue) {
      return nothing;
    }

    if (choice.choice !== FirstPrintIssueChoice.upcoming) {
      return { firstPrintIssueId: issue.id, firstPrintIssueAfter: false };
    }

    // the next one in ship order
    const next = await this.prisma.printIssue.findFirst({
      where: {
        OR: [
          { issueDate: { gt: issue.issueDate } },
          { issueDate: issue.issueDate, number: { gt: issue.number } },
        ],
      },
      orderBy: [{ issueDate: 'asc' }, { number: 'asc' }],
      select: { id: true },
    });

    return next ?
        { firstPrintIssueId: next.id, firstPrintIssueAfter: false }
      : { firstPrintIssueId: issue.id, firstPrintIssueAfter: true };
  }

  public async getUserSubscriptions(userId: string) {
    return this.prisma.subscription.findMany({
      where: {
        userID: userId,
      },
    });
  }

  async createSubscription(
    userId: string,
    { discountCode, ...args }: CreateSubscriptionArgs
  ) {
    const { memberPlan, paymentMethod } =
      await this.validateSubscriptionInput(args);

    let discount: number | undefined = undefined;
    let discountCodeId: string | undefined = undefined;

    if (discountCode) {
      const discountCodeObj =
        await this.discountCodeservice.getValidDiscountCode(
          discountCode,
          memberPlan.id
        );

      discount = Math.round(
        calculateAmountForPeriodicity(
          args.monthlyAmount,
          args.paymentPeriodicity
        ) *
          (discountCodeObj.discountPercent / 100)
      );
      discountCodeId = discountCodeObj.id;
    }

    const {
      autoRenew,
      paymentPeriodicity,
      monthlyAmount,
      subscriptionProperties,
      goodieId,
      firstPrintIssue,
      successURL,
      failureURL,
      deactivateSubscriptionId,
    } = args;

    if (goodieId) {
      await this.goodieService.getValidGoodie(
        goodieId,
        memberPlan.id,
        paymentPeriodicity
      );
    }

    // Check if subscription which should be deactivated exists
    let subscriptionToDeactivate: null | Subscription = null;
    if (deactivateSubscriptionId) {
      subscriptionToDeactivate = await this.prisma.subscription.findUnique({
        where: {
          id: deactivateSubscriptionId,
          userID: userId,
          deactivation: {
            is: null,
          },
        },
        include: {
          deactivation: true,
          periods: true,
        },
      });
      if (!subscriptionToDeactivate)
        throw new BadRequestException(
          `Subscription to deactivate with id ${deactivateSubscriptionId} not found or the subscription is already deactivated!`
        );
    }

    const properties = await this.memberContext.processSubscriptionProperties(
      subscriptionProperties ?? []
    );

    const { subscription, invoice } =
      await this.memberContext.createSubscription({
        userID: userId,
        paymentMethodID: paymentMethod.id,
        paymentPeriodicity,
        monthlyAmount,
        memberPlanID: memberPlan.id,
        properties,
        autoRenew,
        extendable: memberPlan.extendable,
        replacedSubscriptionId: subscriptionToDeactivate?.id,
        discount,
        discountCodeId,
        goodieId,
        ...(await this.firstPrintIssueRef(firstPrintIssue)),
      });

    if (!invoice) {
      logger('mutation.public').error(
        'Could not create new invoice for subscription with ID "%s"',
        subscription.id
      );
      throw new InternalServerErrorException();
    }

    if (subscriptionToDeactivate) {
      await this.memberContext.deactivateSubscription({
        subscription: subscriptionToDeactivate,
        deactivationReason:
          SubscriptionDeactivationReason.userReplacedSubscription,
      });
    }

    return await this.payments.createPaymentWithProvider({
      invoice,
      saveCustomer: true,
      paymentMethodID: paymentMethod.id,
      successURL,
      failureURL,
      userId,
    });
  }

  async createSubscriptionWithConfirmation(
    userId: string,
    args: Omit<CreateSubscriptionWithConfirmationArgs, 'userId'>
  ) {
    try {
      const { memberPlan, paymentMethod } =
        await this.validateSubscriptionInput(args);

      const {
        autoRenew,
        paymentPeriodicity,
        monthlyAmount,
        subscriptionProperties,
        goodieId,
        firstPrintIssue,
      } = args;

      if (goodieId) {
        await this.goodieService.getValidGoodie(
          goodieId,
          memberPlan.id,
          paymentPeriodicity
        );
      }

      const properties = await this.memberContext.processSubscriptionProperties(
        subscriptionProperties ?? []
      );

      const { subscription, invoice } =
        await this.memberContext.createSubscription({
          userID: userId,
          paymentMethodID: paymentMethod.id,
          paymentPeriodicity,
          monthlyAmount,
          memberPlanID: memberPlan.id,
          properties,
          autoRenew,
          extendable: memberPlan.extendable,
          replacedSubscriptionId: undefined,
          startsAt: undefined,
          needsConfirmation: true,
          goodieId,
          ...(await this.firstPrintIssueRef(firstPrintIssue)),
        });

      if (!invoice) {
        logger('mutation.public').error(
          'Could not create new invoice for subscription with ID "%s"',
          subscription.id
        );
        throw new InternalServerErrorException();
      }

      return true;
    } catch (e: any) {
      console.log(e.stack);
      throw e;
    }
  }

  async extendSubscription(userId: string, args: ExtendSubscriptionArgs) {
    const { subscriptionId, successURL, failureURL } = args;

    const subscription = (await this.prisma.subscription.findUnique({
      where: {
        id: subscriptionId,
      },
      include: {
        memberPlan: true,
      },
    })) as SubscriptionWithRelations & { memberPlan: MemberPlan };

    // Allow only valid and subscription belonging to the user to early extend
    if (!subscription || subscription.userID !== userId) {
      logger('extendSubscription').error(
        'Could not find subscription with ID "%s" or subscription does not belong to user "%s"',
        subscriptionId,
        userId
      );
      throw new BadRequestException(`SubscriptionId given not found!`);
    }

    // Prevent user from extending not extendable subscription
    if (!subscription.extendable) {
      throw new BadRequestException(
        `Subscription with id ${subscription.id} is not extendable!`
      );
    }

    // Throw for unsupported payment providers
    const paymentMethod = await this.prisma.paymentMethod.findUnique({
      where: {
        id: subscription.paymentMethodID,
      },
    });
    if (!paymentMethod) {
      logger('extendSubscription').error(
        'Could not find paymentMethod with ID "%s"',
        subscription.paymentMethodID
      );
      throw new InternalServerErrorException();
    }

    const paymentProvider = this.payments
      .getProviders()
      .find(obj => obj.id === paymentMethod.paymentProviderID);

    // Prevent user from creating new invoice while having unpaid invoices
    const unpaidInvoices = await this.prisma.invoice.findMany({
      where: {
        subscriptionID: subscription.id,
        paidAt: null,
      },
    });
    if (unpaidInvoices.length > 0) {
      throw new BadRequestException(
        `You cant create new invoice while you have unpaid invoices!`
      );
    }

    const invoice = await this.memberContext.renewSubscriptionForUser({
      subscription,
    });
    if (!invoice) {
      logger('extendSubscription').error(
        'Could not create new invoice for subscription with ID "%s"',
        subscription.id
      );
      throw new InternalServerErrorException();
    }

    // If payment provider supports off session payment try to charge
    if (!paymentProvider || (await paymentProvider.isOffSession())) {
      const paymentMethod = await this.prisma.paymentMethod.findUnique({
        where: {
          id: subscription.paymentMethodID,
          active: true,
        },
      });

      if (!paymentMethod) {
        logger('extendSubscription').warn(
          'paymentMethod %s not found',
          subscription.paymentMethodID
        );
        throw new InternalServerErrorException();
      }

      const fullUser = await this.prisma.user.findUnique({
        where: { id: subscription.userID },
        include: { address: true, paymentProviderCustomers: true },
      });

      if (!fullUser) {
        logger('extendSubscription').warn(
          'user %s not found',
          subscription.userID
        );
        throw new InternalServerErrorException();
      }

      const customer = fullUser.paymentProviderCustomers.find(
        ppc => ppc.paymentProviderID === paymentMethod.paymentProviderID
      );

      if (!customer) {
        logger('extendSubscription').warn(
          'customer %s not found',
          paymentMethod.paymentProviderID
        );
      } else {
        const user = await this.prisma.user.findUniqueOrThrow({
          where: { id: userId },
        });
        // Charge customer
        try {
          const payment = await this.memberContext.chargeInvoice({
            user,
            invoice,
            paymentMethodID: subscription.paymentMethodID,
            customer,
          });
          if (payment) {
            return payment;
          }
        } catch (e) {
          logger('extendSubscription').warn(
            'Invoice off session charge for subscription %s failed: %s',
            subscription.id,
            e
          );
        }
      }
    }

    return await this.payments.createPaymentWithProvider({
      invoice,
      saveCustomer: true,
      paymentMethodID: subscription.paymentMethodID,
      successURL,
      failureURL,
      migrateToTargetPaymentMethodID:
        subscription.memberPlan.migrateToTargetPaymentMethodID ?? undefined,
    });
  }

  async updateSubscription(
    id: string,
    input: Pick<
      Prisma.SubscriptionUncheckedUpdateInput,
      | 'memberPlanID'
      | 'paymentPeriodicity'
      | 'monthlyAmount'
      | 'autoRenew'
      | 'paymentMethodID'
      | 'userID'
    >
  ) {
    const {
      memberPlanID,
      paymentPeriodicity,
      monthlyAmount,
      autoRenew,
      paymentMethodID,
      userID,
    } = input;

    // scoped to the requesting user, otherwise anybody could change a foreign
    // subscription by its id
    const subscription = await this.prisma.subscription.findUnique({
      where: { id, userID: userID as string },
      include: {
        deactivation: true,
      },
    });

    if (!subscription) throw new NotFoundException('subscription', id);

    const memberPlan = await this.memberPlanDataloader.load(
      memberPlanID as string
    );
    if (!memberPlan) {
      throw new NotFoundException('MemberPlan', memberPlanID as string);
    }

    const paymentMethod = await this.prisma.paymentMethod.findUnique({
      where: { id: paymentMethodID as string, active: true },
    });

    if (!paymentMethod) {
      throw new NotFoundException('PaymentMethod', paymentMethodID as string);
    }

    if (
      paymentMethod.id !== subscription.paymentMethodID &&
      (await isPaymentMethodRetired(this.prisma, paymentMethod))
    ) {
      throw new BadRequestException(
        `PaymentMethod ${paymentMethod.id} is no longer offered`
      );
    }

    const effectivePeriodicity =
      (paymentPeriodicity as PaymentPeriodicity | undefined) ??
      subscription.paymentPeriodicity;

    if (
      !monthlyAmount ||
      calculatePeriodAmount(monthlyAmount as number, effectivePeriodicity) <
        getPeriodPriceRange(memberPlan, effectivePeriodicity).amountMin
    )
      throw new BadRequestException(`Monthly amount is not enough`);

    if (subscription.deactivation) {
      throw new Error(
        'You are not allowed to change a deactivated subscription!'
      );
    }

    if (!subscription.extendable && autoRenew) {
      throw new Error(
        "You can't make a non extendable subscription autoRenew!"
      );
    }

    await this.memberContext.validateSubscriptionPaymentConfiguration(
      memberPlan,
      autoRenew as boolean,
      paymentPeriodicity as PaymentPeriodicity,
      paymentMethodID as string
    );

    // handle remote managed subscriptions (Payrexx Subscription)
    const paymentMethodRemote = await this.prisma.paymentMethod.findUnique({
      where: { id: subscription.paymentMethodID as string, active: true },
    });
    const paymentProvider = this.payments
      .getProviders()
      .find(
        paymentProvider =>
          paymentProvider.id === paymentMethodRemote?.paymentProviderID
      );

    if (paymentProvider?.remoteManagedSubscription) {
      await this.memberContext.updateRemoteSubscription({
        paymentProvider,
        originalSubscription: subscription,
        input: input as Subscription,
      });
    }

    const updateSubscription = await this.prisma.subscription.update({
      where: { id },
      data: {
        userID: subscription.userID ?? userID,
        memberPlanID,
        paymentPeriodicity,
        monthlyAmount,
        autoRenew,
        paymentMethodID,
      },
      include: {
        deactivation: true,
        periods: true,
      },
    });

    if (!updateSubscription) throw new Error('Error during updateSubscription');

    return await this.memberContext.handleSubscriptionChange({
      subscription: updateSubscription,
    });
  }

  async cancelUserSubscription(userId: string, subscriptionId: string) {
    const subscription = await this.prisma.subscription.findUnique({
      where: {
        id: subscriptionId,
        userID: userId,
      },
      include: {
        deactivation: true,
        periods: true,
      },
    });

    if (!subscription) {
      throw new BadRequestException(`Subscription not found ${subscriptionId}`);
    }

    if (subscription.deactivation) {
      const msg =
        subscription.deactivation.date < new Date() ?
          'Subscription is already canceled'
        : 'Subscription is already marked to be canceled';
      throw new BadRequestException(msg);
    }

    await this.memberContext.deactivateSubscription({
      subscription,
      deactivationReason: SubscriptionDeactivationReason.userSelfDeactivated,
    });

    const updatedSubscription = await this.prisma.subscription.findUnique({
      where: { id: subscriptionId },
      include: {
        deactivation: true,
        periods: true,
      },
    });

    if (!updatedSubscription) {
      throw new BadRequestException(`Subscription not found ${subscriptionId}`);
    }

    return updatedSubscription;
  }

  async reactivateUserSubscription(userId: string, subscriptionId: string) {
    const subscription = await this.prisma.subscription.findUnique({
      where: {
        id: subscriptionId,
        userID: userId,
      },
      include: {
        deactivation: true,
      },
    });

    if (!subscription) {
      throw new BadRequestException(`Subscription not found ${subscriptionId}`);
    }

    if (!subscription.deactivation) {
      throw new BadRequestException('Subscription is not canceled');
    }

    return this.subscriptionService.reactivateSubscription(subscriptionId);
  }

  private async validateSubscriptionInput({
    memberPlanID,
    memberPlanSlug,
    autoRenew,
    paymentPeriodicity,
    monthlyAmount,
    paymentMethodID,
    paymentMethodSlug,
  }: Omit<
    CreateSubscriptionArgs,
    | 'subscriptionProperties'
    | 'successURL'
    | 'failureURL'
    | 'deactivateSubscriptionId'
  >) {
    await this.memberContext.validateInputParamsCreateSubscription(
      memberPlanID,
      memberPlanSlug,
      paymentMethodID,
      paymentMethodSlug
    );

    const memberPlan =
      memberPlanID ?
        await this.memberPlanDataloader.load(memberPlanID)
      : await this.memberPlanService.getMemberPlanBySlug(memberPlanSlug ?? '');
    if (!memberPlan) {
      throw new BadRequestException(
        `MemberPlan not found ${memberPlanID || memberPlanSlug}`
      );
    }

    if (!memberPlan.active) {
      throw new BadRequestException(`MemberPlan ${memberPlan.id} not active`);
    }

    const paymentMethod = await this.prisma.paymentMethod.findFirst({
      where: {
        active: true,
        OR: [{ id: paymentMethodID }, { slug: paymentMethodSlug }],
      },
    });

    if (!paymentMethod) {
      throw new BadRequestException(
        `PaymentMethod not found ${paymentMethodID || paymentMethodSlug}`
      );
    }

    if (await isPaymentMethodRetired(this.prisma, paymentMethod)) {
      throw new BadRequestException(
        `PaymentMethod ${paymentMethod.id} is no longer offered`
      );
    }

    if (
      calculatePeriodAmount(monthlyAmount, paymentPeriodicity) <
      getPeriodPriceRange(memberPlan, paymentPeriodicity).amountMin
    ) {
      throw new BadRequestException(`Monthly amount not enough`);
    }

    await this.memberContext.validateSubscriptionPaymentConfiguration(
      memberPlan,
      autoRenew,
      paymentPeriodicity,
      paymentMethod.id
    );

    return {
      memberPlan,
      paymentMethod,
    };
  }
}
