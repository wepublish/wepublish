import { ForbiddenException } from '@nestjs/common';
import {
  Args,
  Int,
  Mutation,
  Parent,
  Query,
  ResolveField,
  Resolver,
} from '@nestjs/graphql';
import {
  attachmentIdsFor,
  attachmentIdsOf,
  MailContext,
  MailTemplateStatus,
} from '@wepublish/mail/api';
import {
  CanCreateMailTemplates,
  CanDeleteMailTemplates,
  CanGetMailTemplates,
  CanSendMailTemplates,
  CanSendTestMailTemplates,
  CanUpdateMailTemplates,
} from '@wepublish/permissions';
import {
  MailProviderModel,
  MailTemplateInput,
  MailTemplateLetterPreviewModel,
  MailTemplateMemberPlanModel,
  MailTemplateModel,
  MailTemplatePreviewInput,
  MailTemplatePreviewModel,
  MailTemplateSubscriptionOption,
  MailTemplateVariantModel,
  SendTestMailTemplateInput,
} from './mail-template.model';
import { MailChannel, PrismaClient } from '@prisma/client';
import {
  Authenticated,
  AuthSession,
  CurrentUser,
  requireSessionUser,
} from '@wepublish/authentication/api';
import { Feature } from '@wepublish/features/api';
import {
  hasPermission,
  Permissions,
  permissionsOf,
} from '@wepublish/permissions/api';
import { MailTemplateService } from './mail-template.service';
import { UsedMailTemplateDataloader } from './used-mail-template.dataloader';
import {
  MailTemplateLetterDetailDataloader,
  MailTemplateVariantDataloader,
  MailTemplateVariantSummaryDataloader,
  MailTemplateVariantWithAttachments,
} from './mail-template-variant.dataloader';
import { MailTemplateMemberPlanDataloader } from './mail-template-member-plan.dataloader';
import { MailTemplateAttachmentDataloader } from './mail-template-attachment.dataloader';
import { MailTemplateContextId } from './mail-template-data';

const LETTER_CHANNEL_ASKED_BY = [CanGetMailTemplates, CanSendMailTemplates];

@Resolver(() => MailTemplateModel)
export class MailTemplatesResolver {
  constructor(
    private prismaService: PrismaClient,
    private mailContext: MailContext,
    private mailTemplateService: MailTemplateService,
    private usedMailTemplateDataloader: UsedMailTemplateDataloader,
    private variantDataloader: MailTemplateVariantDataloader,
    private variantSummaryDataloader: MailTemplateVariantSummaryDataloader,
    private letterDetailDataloader: MailTemplateLetterDetailDataloader,
    private memberPlanDataloader: MailTemplateMemberPlanDataloader,
    private attachmentDataloader: MailTemplateAttachmentDataloader
  ) {}

  @Permissions(CanGetMailTemplates)
  @Query(() => [MailTemplateModel], {
    description: `Return all mail templates`,
  })
  async mailTemplates() {
    return this.prismaService.mailTemplate.findMany({
      orderBy: [{ name: 'asc' }],
    });
  }

  @Permissions(CanGetMailTemplates)
  @Query(() => MailTemplateModel, {
    nullable: true,
    description: `Return a single mail template; its \`variants\` carry the html and text bodies.`,
  })
  async mailTemplate(@Args('id') id: string) {
    return this.prismaService.mailTemplate.findUnique({
      where: { id },
    });
  }

  @Permissions(CanGetMailTemplates)
  @Query(() => MailProviderModel)
  async provider() {
    const provider = await this.mailContext.mailProvider;
    return { name: provider.getName() };
  }

  @Permissions(CanGetMailTemplates)
  @Query(() => [MailTemplateSubscriptionOption], {
    description: `Search subscriptions to use as sample data for previews/tests`,
  })
  async mailTemplateSubscriptions(
    @Args('query', { nullable: true }) query?: string
  ): Promise<MailTemplateSubscriptionOption[]> {
    const subscriptions = await this.prismaService.subscription.findMany({
      take: 20,
      orderBy: { createdAt: 'desc' },
      where:
        query ?
          {
            user: {
              OR: [
                { email: { contains: query, mode: 'insensitive' } },
                { name: { contains: query, mode: 'insensitive' } },
                { firstName: { contains: query, mode: 'insensitive' } },
              ],
            },
          }
        : undefined,
      include: { user: true, memberPlan: true },
    });

    return subscriptions.map(subscription => ({
      id: subscription.id,
      label: `${subscription.user?.email ?? 'unknown'} — ${
        subscription.memberPlan?.name ?? 'plan'
      } (${subscription.paymentPeriodicity})`,
    }));
  }

  @Permissions(CanGetMailTemplates)
  @Query(() => MailTemplatePreviewModel, {
    description: `Render a draft mail template with a mail type's sample data`,
  })
  async mailTemplatePreview(
    @Args('input') input: MailTemplatePreviewInput
  ): Promise<MailTemplatePreviewModel> {
    return this.mailTemplateService.preview({
      contextId: input.contextId as MailTemplateContextId,
      subscriptionId: input.subscriptionId,
      subject: input.subject,
      html: input.htmlContent,
      text: input.textContent,
      attachmentIds: input.attachmentIds,
    });
  }

  // Asked by both the template editor and the send page, so either permission
  // is enough.
  @Feature('paper-letters')
  @Authenticated()
  @Query(() => Boolean, {
    description: `Whether a letter integration is configured, so letters can be previewed and sent. False: sending letters and recomputeDeliverySuggestions are refused, and letter previews fail. Needs the permission to read mail templates or the one to send them.`,
  })
  letterChannelAvailable(
    @CurrentUser() session: AuthSession
  ): Promise<boolean> {
    const granted = permissionsOf(session);

    if (
      !LETTER_CHANNEL_ASKED_BY.some(permission =>
        hasPermission(permission, granted)
      )
    ) {
      throw new ForbiddenException(
        'letterChannelAvailable needs the permission to read mail templates or the one to send them.'
      );
    }

    return this.mailTemplateService.isLetterChannelAvailable();
  }

  @Feature('paper-letters')
  @Permissions(CanGetMailTemplates)
  @Query(() => MailTemplateLetterPreviewModel, {
    description: `Render a draft mail template as the letter a send would print`,
  })
  async mailTemplateLetterPreview(
    @Args('input') input: MailTemplatePreviewInput
  ): Promise<MailTemplateLetterPreviewModel> {
    return this.mailTemplateService.previewLetter({
      contextId: input.contextId as MailTemplateContextId,
      subscriptionId: input.subscriptionId,
      html: input.htmlContent,
      letterLayoutId: input.letterLayoutId,
      attachmentIds: input.attachmentIds,
    });
  }

  @Permissions(CanCreateMailTemplates)
  @Mutation(() => MailTemplateModel, {
    description: `Create a new mail template`,
  })
  async createMailTemplate(@Args('input') input: MailTemplateInput) {
    return this.mailTemplateService.createMailTemplate(input);
  }

  @Permissions(CanUpdateMailTemplates)
  @Mutation(() => MailTemplateModel, {
    description: `Update a mail template. name is always written; description, context and a letter's letterLayoutId left out stay as they are. A version handed in replaces that version: a left-out textContent, sameAsMail or ownAttachments is cleared, left-out attachmentIds keep its documents. A version left out stays. An unknown id is refused as not found (mailTemplates lists the ids).`,
  })
  async updateMailTemplate(
    @Args('id') id: string,
    @Args('input') input: MailTemplateInput
  ) {
    return this.mailTemplateService.updateMailTemplate(id, input);
  }

  @Permissions(CanUpdateMailTemplates)
  @Mutation(() => Boolean, {
    nullable: true,
    description: `Remove what a template says on one channel. Refused while something still sends the template on that channel, and for its last version.`,
  })
  async deleteMailTemplateVariant(
    @Args('templateId') templateId: string,
    @Args('channel', { type: () => MailChannel }) channel: MailChannel
  ) {
    await this.mailTemplateService.deleteMailTemplateVariant(
      templateId,
      channel
    );
  }

  @Permissions(CanDeleteMailTemplates)
  @Mutation(() => Boolean, {
    nullable: true,
    description: `Delete a mail template for good. Refused while a subscription flow, a system mail or a gift code offer sends it (take it off there first), and for good once it sent a mail or a manual send (createMailSendJob, sendMailTemplateToUser) used it: rename it instead.`,
  })
  async deleteMailTemplate(@Args('id') id: string) {
    await this.mailTemplateService.deleteMailTemplate(id);
  }

  @Permissions(CanUpdateMailTemplates)
  @Mutation(() => Int, {
    description: `Import HTML/subject from the mail provider, overwriting local content`,
  })
  async importMailTemplatesFromProvider(): Promise<number> {
    return this.mailTemplateService.importFromProvider();
  }

  @Permissions(CanSendTestMailTemplates)
  @Mutation(() => Boolean, {
    nullable: true,
    description: `Send a test mail for a draft template`,
  })
  async sendTestMailTemplate(
    @CurrentUser() session: AuthSession,
    @Args('input') input: SendTestMailTemplateInput
  ) {
    const user = requireSessionUser(session);

    // Test mails always go to the current editor only — never an arbitrary
    // address — and carry that user's own login token.
    await this.mailTemplateService.sendTest({
      contextId: input.contextId as MailTemplateContextId,
      subscriptionId: input.subscriptionId,
      currentUserId: user.id,
      recipient: user.email,
      subject: input.subject,
      html: input.htmlContent,
      text: input.textContent,
      attachmentIds: input.attachmentIds,
    });
  }

  @ResolveField('attachmentIds', () => [String], {
    description:
      "The documents a send of the template on this channel carries, in their order: the version's own, or the email's for a letter that says what the email says and has none of its own.",
  })
  async attachmentIds(
    @Parent() template: MailTemplateModel,
    @Args('channel', {
      type: () => MailChannel,
      defaultValue: MailChannel.mail,
    })
    channel: MailChannel
  ): Promise<string[]> {
    return attachmentIdsFor(
      (await this.attachmentDataloader.load(template.id)) ?? [],
      channel
    );
  }

  @ResolveField('attachmentNames', () => [String], {
    description:
      'Title, or else the filename, of each document a send on this channel carries, in their order. For the template table.',
  })
  async attachmentNames(
    @Parent() template: MailTemplateModel,
    @Args('channel', {
      type: () => MailChannel,
      defaultValue: MailChannel.mail,
    })
    channel: MailChannel
  ): Promise<string[]> {
    const versions = (await this.attachmentDataloader.load(template.id)) ?? [];
    const names = new Map(
      versions
        .flatMap(({ attachments }) => attachments)
        .map(({ documentId, document }) => [
          documentId,
          document.title || document.filename || '',
        ])
    );

    return attachmentIdsFor(versions, channel).map(id => names.get(id) ?? '');
  }

  @ResolveField('status', () => MailTemplateStatus, {
    description: 'Status of the template',
  })
  async status(
    @Parent() template: MailTemplateModel
  ): Promise<MailTemplateStatus> {
    // Batched: this field resolves once per template, so looking the usage up
    // per template would fan a single `mailTemplates` query out into one lookup
    // per row and exhaust the connection pool.
    const isUsed = await this.usedMailTemplateDataloader.load(template.id);

    return isUsed ? MailTemplateStatus.Ok : MailTemplateStatus.Unused;
  }

  @ResolveField('channels', () => [MailChannel], {
    description: 'The channels this template is written for, the email first.',
  })
  async channels(
    @Parent() template: MailTemplateModel
  ): Promise<MailChannel[]> {
    const variants = await this.variantSummaryDataloader.load(template.id);

    return (variants ?? []).map(({ channel }) => channel);
  }

  @ResolveField('subject', () => String, {
    description:
      'The subject of the email version; the title of the letter for a template written as a letter only.',
  })
  async subject(@Parent() template: MailTemplateModel): Promise<string> {
    const variants = await this.variantSummaryDataloader.load(template.id);

    return variants?.[0]?.subject ?? '';
  }

  @ResolveField('letterLayoutName', () => String, {
    nullable: true,
    description:
      'Name of the stationery the letter version is set on. Null for the default stationery and for a template without a letter version.',
  })
  async letterLayoutName(
    @Parent() template: MailTemplateModel
  ): Promise<string | null> {
    const letter = await this.letterDetailDataloader.load(template.id);

    return letter?.letterLayout?.name ?? null;
  }

  @ResolveField('memberPlans', () => [MailTemplateMemberPlanModel], {
    description:
      'The member plans whose communication flow sends this template, by name. The default flow belongs to no plan and is not listed.',
  })
  async memberPlans(
    @Parent() template: MailTemplateModel
  ): Promise<MailTemplateMemberPlanModel[]> {
    return (await this.memberPlanDataloader.load(template.id)) ?? [];
  }

  @ResolveField('variants', () => [MailTemplateVariantModel], {
    description:
      'What the template says on each channel, bodies included. Ask for it on a single template, not on a list.',
  })
  async variants(
    @Parent() template: MailTemplateModel
  ): Promise<
    (MailTemplateVariantWithAttachments & MailTemplateVariantModel)[]
  > {
    return ((await this.variantDataloader.load(template.id)) ?? []).map(
      variant => ({ ...variant, attachmentIds: attachmentIdsOf(variant) })
    );
  }

  private async variantOf(
    template: MailTemplateModel,
    channel: MailChannel
  ): Promise<MailTemplateVariantWithAttachments | undefined> {
    return (await this.variants(template)).find(
      variant => variant.channel === channel
    );
  }

  @ResolveField('htmlContent', () => String, {
    deprecationReason: 'Use `variants`: a template has a body per channel.',
  })
  async htmlContent(@Parent() template: MailTemplateModel): Promise<string> {
    return (
      (await this.variantOf(template, MailChannel.mail))?.htmlContent ?? ''
    );
  }

  @ResolveField('textContent', () => String, {
    nullable: true,
    deprecationReason: 'Use `variants`: a template has a body per channel.',
  })
  async textContent(
    @Parent() template: MailTemplateModel
  ): Promise<string | null> {
    return (
      (await this.variantOf(template, MailChannel.mail))?.textContent ?? null
    );
  }

  @ResolveField('letterLayoutId', () => String, {
    nullable: true,
    deprecationReason: 'Use the letter entry of `variants`.',
  })
  async letterLayoutId(
    @Parent() template: MailTemplateModel
  ): Promise<string | null> {
    return (
      (await this.variantOf(template, MailChannel.letter))?.letterLayoutId ??
      null
    );
  }
}
