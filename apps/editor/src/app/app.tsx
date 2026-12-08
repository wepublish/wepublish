import { gql } from '@apollo/client';
import { useMutation } from '@apollo/client/react';
import { css, Global } from '@emotion/react';
import {
  BannerList,
  CreateBannerForm,
  EditBannerForm,
} from '@wepublish/banner/editor';
import {
  ConsentCreateView,
  ConsentEditView,
  ConsentList,
  UserConsentCreateView,
  UserConsentEditView,
  UserConsentList,
} from '@wepublish/consent/editor';
import {
  CreateCrowdfundingForm,
  CrowdfundingList,
  EditCrowdfundingForm,
} from '@wepublish/crowdfunding/editor';
import {
  getApiClientV2,
  LocalStorageKey,
  TagType,
} from '@wepublish/editor/api';
import { ImportableEventListView } from '@wepublish/event/import/editor';
import {
  MailLogList,
  MailSendPage,
  DeliveryChannelPage,
  LegacyFlowRedirect,
  LetterLayoutEdit,
  LetterLayoutList,
  MailTemplateEdit,
  MailTemplateList,
  MemberPlanCreateView,
  MemberPlanEditView,
  SubscriptionFlowOverview,
  SubscriptionFlowPage,
} from '@wepublish/membership/editor';
import { SettingList } from '@wepublish/settings/editor';
import {
  AuthContext,
  AuthDispatchActionType,
  AuthDispatchContext,
  createCheckedFeatureComponent,
  SnackbarHost,
  useReportQueryErrors,
} from '@wepublish/ui/editor';
import { lazy, Suspense, useContext, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  createBrowserRouter,
  Navigate,
  Route,
  RouterProvider,
  Routes,
} from 'react-router-dom';

import { Base } from './base';
import { EditorCommandPaletteSurface } from './commandPalette/editorCommandPalette';
import { EditorGlobalStyles } from './editorGlobalStyles';
import { Login } from './login';
import { LoginJwt } from './loginJwt';
import { loginRedirectUrl } from './loginRedirect';
import { LoginWepublish } from './loginWepublish';
import { DocumentTitle } from './pageTitle/documentTitle';
import { ResetPassword } from './resetPassword';
import { ArticleTemplateEditView } from './routes/articleTemplate/articleTemplateEditView';
import { ArticleTemplateList } from './routes/articleTemplate/articleTemplateList';
import { RouteErrorBoundary } from './routeErrorBoundary';
import { ArticleEditor } from './routes/articles/articleEditor';
import { ArticleList } from './routes/articles/articleList';
import { AudienceDashboard } from './routes/audience/audience-dashboard';
import { AuditLogList } from './routes/auditLog/auditLogList';
import { AuthorList } from './routes/authors/authorList';
import { BlockStyleList } from './routes/blockStyles/blockStyleList';
import { BlockTemplateEditView } from './routes/blockTemplate/blockTemplateEditView';
import { BlockTemplateList } from './routes/blockTemplate/blockTemplateList';
import { CommentRatingEditView } from './routes/commentRatings/commentRatingEditView';
import { CommentEditView } from './routes/comments/commentEditView';
import { CommentList } from './routes/comments/commentList';
import { Dashboard } from './routes/dashboard/dashboard';
import { DiscountCodeCreateView } from './routes/discountCode/discountCodeCreateView';
import { DiscountCodeEditView } from './routes/discountCode/discountCodeEditView';
import { DiscountCodeList } from './routes/discountCode/discountCodeList';
import { DiscountCodeUsageView } from './routes/discountCode/discountCodeUsageView';
import { DocumentList } from './routes/documents/documentList';
import { AudioEditRoute } from './routes/audio/audioEditRoute';
import { AudioList as UncheckedAudioList } from './routes/audio/audioList';
import { AudioUploadRoute } from './routes/audio/audioUploadRoute';
import { VideoEditRoute } from './routes/videos/videoEditRoute';
import { VideoList as UncheckedVideoList } from './routes/videos/videoList';
import { VideoUploadRoute } from './routes/videos/videoUploadRoute';
import { EventCreateView } from './routes/events/eventCreateView';
import { EventEditView } from './routes/events/eventEditView';
import { EventListView } from './routes/events/eventListView';
import { ExternalAppIframeView } from './routes/externalApps/externalAppIframeView';
import { ExternalApps } from './routes/externalApps/externalAppsEdit';
import { GoodieCreateView } from './routes/goodie/goodieCreateView';
import { GoodieEditView } from './routes/goodie/goodieEditView';
import { GoodieList } from './routes/goodie/goodieList';
import { GiftCodeList as GiftCodeListRoute } from './routes/giftCode/giftCodeList';
import { GiftCodeOfferCreateView as GiftCodeOfferCreateRoute } from './routes/giftCode/giftCodeOfferCreateView';
import { GiftCodeOfferEditView as GiftCodeOfferEditRoute } from './routes/giftCode/giftCodeOfferEditView';
import { GiftCodeOfferList as GiftCodeOfferListRoute } from './routes/giftCode/giftCodeOfferList';
import { ImageList } from './routes/images/imageList';
import { IntegrationEditView } from './routes/integrations/integrationEditView';
import { IntegrationList } from './routes/integrations/integrationList';
import { MemberPlanList } from './routes/memberPlans/memberPlanList';
import { NavigationList } from './routes/navigations/navigationList';
import { NetworkContentPage } from './routes/networkContent/networkContentPage';
import { PageTemplateEditView } from './routes/pageTemplate/pageTemplateEditView';
import { PageTemplateList } from './routes/pageTemplate/pageTemplateList';
import { NotificationsPage } from './routes/notifications/notificationsPage';
import { PageEditor } from './routes/pages/pageEditor';
import { PageList } from './routes/pages/pageList';
import { PaymentMethodList } from './routes/paymentMethods/paymentMethodList';
import { PaywallCreateView } from './routes/paywall/paywallCreateView';
import { PaywallEditView } from './routes/paywall/paywallEditView';
import { PaywallList } from './routes/paywall/paywallList';
import { PeerArticleList } from './routes/peerArticles/peerArticleList';
import { PeerList } from './routes/peers/peerList';
import { PollEditView } from './routes/polls/pollEditView';
import { PollList } from './routes/polls/pollList';
import { PollVoteListContainer } from './routes/polls/PollVotesListContainer';
import { SeoChecklist } from './routes/seo/seoChecklist';
import { SubscriptionEditView } from './routes/subscriptions/subscriptionEditView';
import { SubscriptionList } from './routes/subscriptions/subscriptionList';
import { TagCreateView } from './routes/tags/tagCreateView';
import { TagEditView } from './routes/tags/tagEditView';
import { TagList } from './routes/tags/tagList';
import { ApiTokenGenerateRoute } from './routes/apiTokens/apiTokenGenerateRoute';
import { ApiTokenList } from './routes/apiTokens/apiTokenList';
import { TokenList } from './routes/tokens/tokenList';
import { UserRoleList } from './routes/userRoles/userRoleList';
import { UserCreateView } from './routes/users/userCreateView';
import { UserEditView } from './routes/users/userEditView';
import { UserList } from './routes/users/userList';
import { WebsiteSettingsItem } from './routes/website-settings/website-settings-item';
import { WebsiteSettingsList } from './routes/website-settings/website-settings-list';
import { SetNewPassword } from './setNewPassword';

// For the time being, lazy load the newsletter editor.
// Checked outside the lazy so the chunk is not even fetched while it is off.
const newsletter = () => import('@wepublish/newsletter/editor');
const withNewsletterFeature =
  createCheckedFeatureComponent('newsletter-editor');
const NewsletterCampaignList = withNewsletterFeature(
  lazy(() => newsletter().then(m => ({ default: m.NewsletterCampaignList })))
);
const NewsletterCampaignEditor = withNewsletterFeature(
  lazy(() => newsletter().then(m => ({ default: m.NewsletterCampaignEditor })))
);
const NewsletterCampaignPreview = withNewsletterFeature(
  lazy(() => newsletter().then(m => ({ default: m.NewsletterCampaignPreview })))
);

// The print export ships dark too; its chunk is only fetched where it is on.
const printIssue = () => import('@wepublish/print-issue/editor');
const withPrintExport = createCheckedFeatureComponent('print-export');
const PrintIssueList = withPrintExport(
  lazy(() => printIssue().then(m => ({ default: m.PrintIssueList })))
);
const PrintIssueListView = withPrintExport(
  lazy(() => printIssue().then(m => ({ default: m.PrintIssueListView })))
);

const withMediaUploadsFeature = createCheckedFeatureComponent(
  'video-audio-uploads'
);
const VideoList = withMediaUploadsFeature(UncheckedVideoList);
const AudioList = withMediaUploadsFeature(UncheckedAudioList);
const withGiftCodesFeature = createCheckedFeatureComponent('gift-codes');
const GiftCodeOfferList = withGiftCodesFeature(GiftCodeOfferListRoute);
const GiftCodeOfferCreateView = withGiftCodesFeature(GiftCodeOfferCreateRoute);
const GiftCodeOfferEditView = withGiftCodesFeature(GiftCodeOfferEditRoute);
const GiftCodeList = withGiftCodesFeature(GiftCodeListRoute);

const PuckArticleEditor = lazy(() =>
  import('./routes/puck/puck-article-editor').then(m => ({
    default: m.PuckArticleEditor,
  }))
);
const PuckPageEditor = lazy(() =>
  import('./routes/puck/puck-page-editor').then(m => ({
    default: m.PuckPageEditor,
  }))
);
const PuckArticleTemplateEditor = lazy(() =>
  import('./routes/puck/puck-article-template-editor').then(m => ({
    default: m.PuckArticleTemplateEditor,
  }))
);
const PuckBlockTemplateEditor = lazy(() =>
  import('./routes/puck/puck-block-template-editor').then(m => ({
    default: m.PuckBlockTemplateEditor,
  }))
);
const PuckPageTemplateEditor = lazy(() =>
  import('./routes/puck/puck-page-template-editor').then(m => ({
    default: m.PuckPageTemplateEditor,
  }))
);

const LogoutMutation = gql`
  mutation Logout {
    revokeActiveSession
  }
`;

const Logout = () => {
  const [logout] = useMutation(LogoutMutation, {
    client: getApiClientV2(),
  });
  const { session } = useContext(AuthContext);
  const authDispatch = useContext(AuthDispatchContext);

  useEffect(() => {
    if (session) {
      logout().catch(error => console.warn('Error logging out ', error));
      localStorage.removeItem(LocalStorageKey.SessionToken);
      authDispatch({ type: AuthDispatchActionType.Logout });
    }
  }, [authDispatch, logout, session]);

  return (
    <Navigate
      to="/login"
      replace
    />
  );
};

// Stationery only exists for letters, which ship dark.
const PaperLetterLayoutList =
  createCheckedFeatureComponent('paper-letters')(LetterLayoutList);
const PaperLetterLayoutEdit =
  createCheckedFeatureComponent('paper-letters')(LetterLayoutEdit);
const PaperLetterDeliveryChannel =
  createCheckedFeatureComponent('paper-letter-flow')(DeliveryChannelPage);

function AppRoutes() {
  return (
    <RouteErrorBoundary>
      <EditorCommandPaletteSurface />
      <DocumentTitle />

      <Routes>
        <Route
          path="login"
          element={<Login />}
        />
        <Route
          path="login/jwt/:jwt"
          element={<LoginJwt />}
        />
        <Route
          path="login/wepublish"
          element={<LoginWepublish />}
        />
        <Route
          path="login/reset-password"
          element={<ResetPassword />}
        />
        <Route
          path="login/set-password"
          element={<SetNewPassword />}
        />
        {/* Dashboard Routes */}
        <Route
          path="dashboard"
          element={
            <Base>
              <Dashboard />
            </Base>
          }
        />
        <Route
          path="/"
          element={
            <Base>
              <Dashboard />
            </Base>
          }
        />
        <Route
          path="notifications"
          element={
            <Base>
              <NotificationsPage />
            </Base>
          }
        />
        <Route
          path="audit-log"
          element={
            <Base>
              <AuditLogList />
            </Base>
          }
        />
        {/* External Apps Routes */}
        <Route
          path="dashboard/apps"
          element={
            <Base>
              <ExternalApps />
            </Base>
          }
        />
        <Route
          path="dashboard/apps/create"
          element={
            <Base>
              <ExternalApps />
            </Base>
          }
        />
        <Route
          path="dashboard/apps/edit/:id"
          element={
            <Base>
              <ExternalApps />
            </Base>
          }
        />
        <Route
          path="external-app/:id"
          element={
            <Base>
              <ExternalAppIframeView />
            </Base>
          }
        />
        {/* Articles Routes */}
        <Route
          path="articles"
          element={
            <Base>
              <ArticleList />
            </Base>
          }
        />
        <Route
          path="articles/create"
          element={<ArticleEditor />}
        />
        <Route
          path="articles/templates"
          element={
            <Base>
              <ArticleTemplateList />
            </Base>
          }
        />
        <Route
          path="articles/templates/create"
          element={<ArticleTemplateEditView />}
        />
        <Route
          path="articles/templates/edit/:id"
          element={<ArticleTemplateEditView />}
        />
        <Route
          path="articles/edit/:id"
          element={<ArticleEditor />}
        />
        <Route
          path="puck"
          element={
            <Navigate
              to="/puck/pages/create"
              replace
            />
          }
        />
        <Route
          path="puck/articles/create"
          element={
            <Suspense>
              <PuckArticleEditor />
            </Suspense>
          }
        />
        <Route
          path="puck/articles/edit/:id"
          element={
            <Suspense>
              <PuckArticleEditor />
            </Suspense>
          }
        />
        <Route
          path="puck/pages/create"
          element={
            <Suspense>
              <PuckPageEditor />
            </Suspense>
          }
        />
        <Route
          path="puck/pages/edit/:id"
          element={
            <Suspense>
              <PuckPageEditor />
            </Suspense>
          }
        />
        <Route
          path="puck/templates/articles/create"
          element={
            <Suspense>
              <PuckArticleTemplateEditor />
            </Suspense>
          }
        />
        <Route
          path="puck/templates/articles/edit/:id"
          element={
            <Suspense>
              <PuckArticleTemplateEditor />
            </Suspense>
          }
        />
        <Route
          path="puck/templates/pages/create"
          element={
            <Suspense>
              <PuckPageTemplateEditor />
            </Suspense>
          }
        />
        <Route
          path="puck/templates/pages/edit/:id"
          element={
            <Suspense>
              <PuckPageTemplateEditor />
            </Suspense>
          }
        />
        <Route
          path="puck/templates/blocks/create"
          element={
            <Suspense>
              <PuckBlockTemplateEditor />
            </Suspense>
          }
        />
        <Route
          path="puck/templates/blocks/edit/:id"
          element={
            <Suspense>
              <PuckBlockTemplateEditor />
            </Suspense>
          }
        />
        <Route
          path="articles/peer"
          element={
            <Base>
              <PeerArticleList />
            </Base>
          }
        />
        <Route
          path="articles/tags"
          element={
            <Base>
              <TagList type={TagType.Article} />
            </Base>
          }
        />
        <Route
          path="articles/tags/create"
          element={
            <Base>
              <TagCreateView type={TagType.Article} />
            </Base>
          }
        />
        <Route
          path="articles/tags/edit/:id"
          element={
            <Base>
              <TagEditView type={TagType.Article} />
            </Base>
          }
        />
        <Route
          path="articles/paywalls"
          element={
            <Base>
              <PaywallList />
            </Base>
          }
        />
        <Route
          path="articles/paywalls/edit/:id"
          element={
            <Base>
              <PaywallEditView />
            </Base>
          }
        />
        <Route
          path="articles/paywalls/create"
          element={
            <Base>
              <PaywallCreateView />
            </Base>
          }
        />
        {/* Pages Routes */}
        <Route
          path="pages"
          element={
            <Base>
              <PageList />
            </Base>
          }
        />
        <Route
          path="pages/create"
          element={<PageEditor />}
        />
        <Route
          path="pages/templates"
          element={
            <Base>
              <PageTemplateList />
            </Base>
          }
        />
        <Route
          path="pages/templates/create"
          element={<PageTemplateEditView />}
        />
        <Route
          path="pages/templates/edit/:id"
          element={<PageTemplateEditView />}
        />
        <Route
          path="pages/edit/:id"
          element={<PageEditor />}
        />
        <Route
          path="pages/tags"
          element={
            <Base>
              <TagList type={TagType.Page} />
            </Base>
          }
        />
        <Route
          path="pages/tags/create"
          element={
            <Base>
              <TagCreateView type={TagType.Page} />
            </Base>
          }
        />
        <Route
          path="pages/tags/edit/:id"
          element={
            <Base>
              <TagEditView type={TagType.Page} />
            </Base>
          }
        />
        {/* BlockStyle Routes */}
        <Route
          path="block-content/styles"
          element={
            <Base>
              <BlockStyleList />
            </Base>
          }
        />
        {/* BlockTemplate Routes */}
        <Route
          path="block-content/templates"
          element={
            <Base>
              <BlockTemplateList />
            </Base>
          }
        />
        <Route
          path="block-content/templates/create"
          element={<BlockTemplateEditView />}
        />
        <Route
          path="block-content/templates/edit/:id"
          element={<BlockTemplateEditView />}
        />

        {/* Crowdfunding Routes */}
        <Route
          path="crowdfundings"
          element={
            <Base>
              <CrowdfundingList />
            </Base>
          }
        />
        <Route
          path="crowdfundings/create"
          element={
            <Base>
              <CreateCrowdfundingForm />
            </Base>
          }
        />
        <Route
          path="crowdfundings/edit/:id"
          element={
            <Base>
              <EditCrowdfundingForm />
            </Base>
          }
        />

        {/* Poll Routes */}
        <Route
          path="polls"
          element={
            <Base>
              <PollList />
            </Base>
          }
        />
        <Route
          path="polls/edit/:id"
          element={
            <Base>
              <PollEditView />
            </Base>
          }
        />
        <Route
          path="polls/votes/:pollId"
          element={
            <Base>
              <PollVoteListContainer />
            </Base>
          }
        />

        {/* Comments Routes */}
        <Route
          path="comments"
          element={
            <Base>
              <CommentList />
            </Base>
          }
        />

        <Route
          path="comments/edit/:id"
          element={
            <Base>
              <CommentEditView />
            </Base>
          }
        />

        <Route
          path="comments/tags"
          element={
            <Base>
              <TagList type={TagType.Comment} />
            </Base>
          }
        />
        <Route
          path="comments/tags/create"
          element={
            <Base>
              <TagCreateView type={TagType.Comment} />
            </Base>
          }
        />
        <Route
          path="comments/tags/edit/:id"
          element={
            <Base>
              <TagEditView type={TagType.Comment} />
            </Base>
          }
        />

        <Route
          path="comments/rating"
          element={
            <Base>
              <CommentRatingEditView />
            </Base>
          }
        />

        {/* Events Routes */}
        <Route
          path="events"
          element={
            <Base>
              <EventListView />
            </Base>
          }
        />

        <Route
          path="events/create"
          element={
            <Base>
              <EventCreateView />
            </Base>
          }
        />

        <Route
          path="events/edit/:id"
          element={
            <Base>
              <EventEditView />
            </Base>
          }
        />

        <Route
          path="events/tags"
          element={
            <Base>
              <TagList type={TagType.Event} />
            </Base>
          }
        />
        <Route
          path="events/tags/create"
          element={
            <Base>
              <TagCreateView type={TagType.Event} />
            </Base>
          }
        />
        <Route
          path="events/tags/edit/:id"
          element={
            <Base>
              <TagEditView type={TagType.Event} />
            </Base>
          }
        />

        <Route
          path="events/import"
          element={
            <Base>
              <ImportableEventListView />
            </Base>
          }
        />

        {/* Images Routes */}
        <Route
          path="images"
          element={
            <Base>
              <ImageList />
            </Base>
          }
        />
        <Route
          path="/images/upload"
          element={
            <Base>
              <ImageList />
            </Base>
          }
        />
        <Route
          path="/images/edit/:id"
          element={
            <Base>
              <ImageList />
            </Base>
          }
        />
        {/* Documents Routes */}
        <Route
          path="documents"
          element={
            <Base>
              <DocumentList />
            </Base>
          }
        />
        <Route
          path="/documents/upload"
          element={
            <Base>
              <DocumentList />
            </Base>
          }
        />
        <Route
          path="/documents/edit/:id"
          element={
            <Base>
              <DocumentList />
            </Base>
          }
        />
        {/* Videos Routes */}
        <Route
          path="videos"
          element={
            <Base>
              <VideoList />
            </Base>
          }
        >
          <Route
            path="upload"
            element={<VideoUploadRoute />}
          />
          <Route
            path="edit/:id"
            element={<VideoEditRoute />}
          />
        </Route>
        {/* Audio Routes */}
        <Route
          path="audio"
          element={
            <Base>
              <AudioList />
            </Base>
          }
        >
          <Route
            path="upload"
            element={<AudioUploadRoute />}
          />
          <Route
            path="edit/:id"
            element={<AudioEditRoute />}
          />
        </Route>
        {/* Navigations Routes */}
        <Route
          path="navigations"
          element={
            <Base>
              <NavigationList />
            </Base>
          }
        />
        <Route
          path="navigations/create"
          element={
            <Base>
              <NavigationList />
            </Base>
          }
        />
        <Route
          path="navigations/edit/:id"
          element={
            <Base>
              <NavigationList />
            </Base>
          }
        />
        {/* Newsletter Routes */}
        <Route
          path="newsletter"
          element={
            <Base>
              <Suspense>
                <NewsletterCampaignList />
              </Suspense>
            </Base>
          }
        />
        <Route
          path="newsletter/edit/:id"
          element={
            <Suspense>
              <NewsletterCampaignEditor />
            </Suspense>
          }
        />
        <Route
          path="newsletter/preview/:id"
          element={
            <Suspense>
              <NewsletterCampaignPreview />
            </Suspense>
          }
        />
        <Route
          path="banners"
          element={
            <Base>
              <BannerList />
            </Base>
          }
        />
        <Route
          path="banners/create"
          element={
            <Base>
              <CreateBannerForm />
            </Base>
          }
        />
        <Route
          path="banners/edit/:id"
          element={
            <Base>
              <EditBannerForm />
            </Base>
          }
        />
        {/* Print issues: the issue form is a drawer over the list */}
        <Route
          path="print-issues"
          element={
            <Base>
              <PrintIssueList />
            </Base>
          }
        />
        <Route
          path="print-issues/create"
          element={
            <Base>
              <PrintIssueList />
            </Base>
          }
        />
        <Route
          path="print-issues/edit/:id"
          element={
            <Base>
              <PrintIssueList />
            </Base>
          }
        />
        <Route
          path="print-issues/:id/list"
          element={
            <Base>
              <PrintIssueListView />
            </Base>
          }
        />
        {/* Authors Routes */}
        <Route
          path="authors"
          element={
            <Base>
              <AuthorList />
            </Base>
          }
        />
        <Route
          path="authors/create"
          element={
            <Base>
              <AuthorList />
            </Base>
          }
        />
        <Route
          path="authors/edit/:id"
          element={
            <Base>
              <AuthorList />
            </Base>
          }
        />

        <Route
          path="authors/tags"
          element={
            <Base>
              <TagList type={TagType.Author} />
            </Base>
          }
        />
        <Route
          path="authors/tags/create"
          element={
            <Base>
              <TagCreateView type={TagType.Author} />
            </Base>
          }
        />
        <Route
          path="authors/tags/edit/:id"
          element={
            <Base>
              <TagEditView type={TagType.Author} />
            </Base>
          }
        />

        {/* Users Routes */}
        <Route
          path="users"
          element={
            <Base>
              <UserList />
            </Base>
          }
        />
        <Route
          path="users/create"
          element={
            <Base>
              <UserCreateView />
            </Base>
          }
        />
        <Route
          path="users/edit/:id"
          element={
            <Base>
              <UserEditView />
            </Base>
          }
        />
        {/* User Roles Routes */}
        <Route
          path="userroles"
          element={
            <Base>
              <UserRoleList />
            </Base>
          }
        />
        <Route
          path="userroles/create"
          element={
            <Base>
              <UserRoleList />
            </Base>
          }
        />
        <Route
          path="userroles/edit/:id"
          element={
            <Base>
              <UserRoleList />
            </Base>
          }
        />

        {/* Audience Routes */}
        <Route
          path="audience/dashboard"
          element={
            <Base>
              <AudienceDashboard persist />
            </Base>
          }
        />

        {/* Subscription Routes */}
        <Route
          path="subscriptions"
          element={
            <Base>
              <SubscriptionList />
            </Base>
          }
        />
        <Route
          path="subscriptions/create"
          element={
            <Base>
              <SubscriptionEditView />
            </Base>
          }
        />
        <Route
          path="subscriptions/edit/:id"
          element={
            <Base>
              <SubscriptionEditView />
            </Base>
          }
        />
        {/* Member Plans Routes */}
        <Route
          path="memberplans"
          element={
            <Base>
              <MemberPlanList />
            </Base>
          }
        />
        <Route
          path="memberplans/create"
          element={
            <Base>
              <MemberPlanCreateView />
            </Base>
          }
        />
        <Route
          path="memberplans/edit/:id"
          element={
            <Base>
              <MemberPlanEditView />
            </Base>
          }
        />
        {/* Payment Methods Routes */}
        <Route
          path="paymentmethods"
          element={
            <Base>
              <PaymentMethodList />
            </Base>
          }
        />
        <Route
          path="paymentmethods/create"
          element={
            <Base>
              <PaymentMethodList />
            </Base>
          }
        />
        <Route
          path="paymentmethods/edit/:id"
          element={
            <Base>
              <PaymentMethodList />
            </Base>
          }
        />
        {/* DiscountCode routes */}
        <Route
          path="discountCodes"
          element={
            <Base>
              <DiscountCodeList />
            </Base>
          }
        />
        <Route
          path="discountCodes/edit/:id"
          element={
            <Base>
              <DiscountCodeEditView />
            </Base>
          }
        />
        <Route
          path="discountCodes/create"
          element={
            <Base>
              <DiscountCodeCreateView />
            </Base>
          }
        />
        <Route
          path="discountCodes/usage/:id"
          element={
            <Base>
              <DiscountCodeUsageView />
            </Base>
          }
        />
        <Route
          path="goodies"
          element={
            <Base>
              <GoodieList />
            </Base>
          }
        />
        <Route
          path="goodies/edit/:id"
          element={
            <Base>
              <GoodieEditView />
            </Base>
          }
        />
        <Route
          path="goodies/create"
          element={
            <Base>
              <GoodieCreateView />
            </Base>
          }
        />
        <Route
          path="gift-codes/offers"
          element={
            <Base>
              <GiftCodeOfferList />
            </Base>
          }
        />
        <Route
          path="gift-codes/offers/create"
          element={
            <Base>
              <GiftCodeOfferCreateView />
            </Base>
          }
        />
        <Route
          path="gift-codes/offers/edit/:id"
          element={
            <Base>
              <GiftCodeOfferEditView />
            </Base>
          }
        />
        <Route
          path="gift-codes"
          element={
            <Base>
              <GiftCodeList />
            </Base>
          }
        />
        {/* Consents Routes */}
        <Route
          path="consents"
          element={
            <Base>
              <ConsentList />
            </Base>
          }
        />
        <Route
          path="consents/create"
          element={
            <Base>
              <ConsentCreateView />
            </Base>
          }
        />
        <Route
          path="consents/edit/:id"
          element={
            <Base>
              <ConsentEditView />
            </Base>
          }
        />
        {/* Consents Routes */}
        <Route
          path="userConsents"
          element={
            <Base>
              <UserConsentList />
            </Base>
          }
        />
        <Route
          path="userConsents/create"
          element={
            <Base>
              <UserConsentCreateView />
            </Base>
          }
        />
        <Route
          path="userConsents/edit/:id"
          element={
            <Base>
              <UserConsentEditView />
            </Base>
          }
        />
        <Route
          path="communicationflows"
          element={
            <Base>
              <SubscriptionFlowOverview />
            </Base>
          }
        />
        <Route
          path="communicationflows/flow/:id"
          element={
            <Base>
              <SubscriptionFlowPage />
            </Base>
          }
        />
        {/* Until the overview there was one page per member plan */}
        <Route
          path="communicationflows/edit/:id"
          element={<LegacyFlowRedirect />}
        />
        <Route
          path="mailtemplates"
          element={
            <Base>
              <MailTemplateList />
            </Base>
          }
        />
        <Route
          path="mailtemplates/create"
          element={
            <Base>
              <MailTemplateEdit />
            </Base>
          }
        />
        <Route
          path="mailtemplates/edit/:id"
          element={
            <Base>
              <MailTemplateEdit />
            </Base>
          }
        />
        <Route
          path="letterlayouts"
          element={
            <Base>
              <PaperLetterLayoutList />
            </Base>
          }
        />
        <Route
          path="letterlayouts/create"
          element={
            <Base>
              <PaperLetterLayoutEdit />
            </Base>
          }
        />
        <Route
          path="letterlayouts/edit/:id"
          element={
            <Base>
              <PaperLetterLayoutEdit />
            </Base>
          }
        />
        {/* System mails are part of the automated messages overview */}
        <Route
          path="systemmails"
          element={
            <Navigate
              to="/communicationflows"
              replace
            />
          }
        />
        <Route
          path="mailsend"
          element={
            <Base>
              <MailSendPage />
            </Base>
          }
        />
        <Route
          path="deliverychannel"
          element={
            <Base>
              <PaperLetterDeliveryChannel />
            </Base>
          }
        />
        <Route
          path="deliverychannel/:view"
          element={
            <Base>
              <PaperLetterDeliveryChannel />
            </Base>
          }
        />
        {/* The suggestions are one view of the delivery channel area now */}
        <Route
          path="deliverysuggestions"
          element={
            <Navigate
              to="/deliverychannel/suggestions"
              replace
            />
          }
        />
        <Route
          path="maillog"
          element={
            <Base>
              <MailLogList />
            </Base>
          }
        />
        {/* Peering Routes */}
        <Route
          path="network"
          element={
            <Base>
              <NetworkContentPage />
            </Base>
          }
        />
        <Route
          path="peering"
          element={
            <Base>
              <PeerList />
            </Base>
          }
        />
        <Route
          path="peering/create"
          element={
            <Base>
              <PeerList />
            </Base>
          }
        />
        <Route
          path="peering/edit/:id"
          element={
            <Base>
              <PeerList />
            </Base>
          }
        />
        <Route
          path="peering/profile/edit"
          element={
            <Base>
              <PeerList />
            </Base>
          }
        />
        {/* Tokens Routes */}
        <Route
          path="api-tokens"
          element={
            <Base>
              <ApiTokenList />
            </Base>
          }
        >
          <Route
            path="generate"
            element={<ApiTokenGenerateRoute />}
          />
        </Route>
        <Route
          path="tokens"
          element={
            <Base>
              <TokenList />
            </Base>
          }
        />
        <Route
          path="tokens/generate"
          element={
            <Base>
              <TokenList />
            </Base>
          }
        />
        {/* Integrations Routes */}
        <Route
          path="integrations"
          element={
            <Base>
              <IntegrationList />
            </Base>
          }
        />
        <Route
          path="integrations/:type"
          element={
            <Base>
              <IntegrationEditView />
            </Base>
          }
        />
        <Route
          path="integrations/:type/edit/:id"
          element={
            <Base>
              <IntegrationEditView />
            </Base>
          }
        />
        {/* Settings Routes */}
        <Route
          path="settings"
          element={
            <Base>
              <SettingList />
            </Base>
          }
        />
        <Route
          path="settings/website"
          element={
            <Base>
              <WebsiteSettingsList />
            </Base>
          }
        />
        <Route
          path="settings/website/:category"
          element={
            <Base>
              <WebsiteSettingsItem />
            </Base>
          }
        />
        <Route
          path="settings/seo"
          element={
            <Base>
              <SeoChecklist />
            </Base>
          }
        />
        {/* Logout */}
        <Route
          path="logout"
          element={<Logout />}
        />
      </Routes>
    </RouteErrorBoundary>
  );
}

const router = createBrowserRouter([{ path: '*', element: <AppRoutes /> }]);

export function App() {
  const { session } = useContext(AuthContext);
  const { t } = useTranslation();

  useReportQueryErrors();

  useEffect(() => {
    if (session === null && !window.location.pathname.startsWith('/login')) {
      window.location.href = loginRedirectUrl(window.location);
    }
  }, [session]);

  return (
    <>
      <Global
        styles={theme => css`
          .MuiTableRow-root {
            &.highlighted-row .MuiTableCell-root {
              background-image: linear-gradient(
                var(--wep-row-highlight),
                var(--wep-row-highlight)
              );
            }

            &.approved .MuiTableCell-root {
              background-image: linear-gradient(
                var(--wep-row-approved),
                var(--wep-row-approved)
              );
            }

            &.approved .MuiTableCell-root:first-of-type {
              box-shadow: inset 3px 0 0 var(--wep-accent-approved);
            }

            &.pending-user .MuiTableCell-root,
            &.pending-approval .MuiTableCell-root {
              background-image: linear-gradient(
                var(--wep-row-pending),
                var(--wep-row-pending)
              );
            }

            &.pending-user .MuiTableCell-root:first-of-type,
            &.pending-approval .MuiTableCell-root:first-of-type {
              box-shadow: inset 3px 0 0 var(--wep-accent-pending);
            }

            &.rejected .MuiTableCell-root {
              background-color: rgb(83, 85, 83);
              color: white;
              text-decoration: line-through;
            }
          }

          .icon-selector {
            fill: ${theme.vars.palette.text.secondary};

            &:hover {
              fill: ${theme.vars.palette.primary.main};
            }

            svg {
              fill: inherit;
            }
          }

          .displayThreeLinesOnly {
            overflow: hidden;
            display: -webkit-box;
            -webkit-line-clamp: 3;
            -webkit-box-orient: vertical;
            text-overflow: ellipsis;
            word-wrap: break-word;
            white-space: normal;
          }

          .authorLinks div {
            overflow: visible;
          }
        `}
      />
      <EditorGlobalStyles />
      <SnackbarHost label={t('navbar.notifications')} />
      <RouterProvider router={router} />
    </>
  );
}
