const BLOCKS = /* GraphQL */ `
  fragment Picture on Image {
    id
    title
    description
    filename
    source
  }
  fragment Look on BaseBlock {
    disabled
    blockStyle
    blockStyleName
    timing {
      from
      to
      weekdays
      timeOfDay {
        from
        to
      }
    }
  }
  fragment Words on BlockContent {
    __typename
    ...Look
    ... on RichTextBlock {
      richText
    }
    ... on TitleBlock {
      preTitle
      title
      lead
    }
    ... on QuoteBlock {
      quote
      author
      imageID
      image {
        ...Picture
      }
    }
    ... on ListicleBlock {
      items {
        title
        richText
      }
    }
    ... on ImageBlock {
      caption
      imageID
      linkUrl
      image {
        ...Picture
      }
    }
    ... on ImageGalleryBlock {
      images {
        caption
      }
    }
    ... on BreakBlock {
      text
      richText
      linkText
      linkURL
    }
    ... on EventBlock {
      events {
        name
      }
    }
    ... on PollBlock {
      poll {
        question
      }
    }
    ... on CrowdfundingBlock {
      crowdfunding {
        name
      }
    }
    ... on IFrameBlock {
      title
      url
    }
    ... on BlockTemplateBlock {
      template {
        name
      }
    }
    ... on TeaserGridBlock {
      title
    }
    ... on TeaserGridFlexBlock {
      title
    }
    ... on TeaserListBlock {
      title
    }
    ... on TeaserSlotsBlock {
      title
    }
    ... on YouTubeVideoBlock {
      videoID
    }
    ... on VimeoVideoBlock {
      videoID
    }
    ... on StreamableVideoBlock {
      videoID
    }
    ... on TikTokVideoBlock {
      videoID
    }
    ... on FacebookVideoBlock {
      videoID
    }
    ... on FacebookPostBlock {
      postID
    }
    ... on InstagramPostBlock {
      postID
    }
    ... on TwitterTweetBlock {
      tweetID
    }
  }
  fragment Blocks on BlockContent {
    ...Words
    ... on FlexBlock {
      blocks {
        block {
          ...Words
        }
      }
    }
  }
`;

const TEASERS = /* GraphQL */ `
  fragment Shown on Teaser {
    __typename
    ... on ArticleTeaser {
      title
      article {
        id
        url
        published {
          title
        }
      }
    }
    ... on PageTeaser {
      title
      page {
        id
        url
        published {
          title
        }
      }
    }
    ... on EventTeaser {
      title
      event {
        id
        url
        name
      }
    }
    ... on CustomTeaser {
      title
      contentUrl
    }
  }
  fragment ShownIn on BlockContent {
    __typename
    ... on TeaserGridBlock {
      teasers {
        ...Shown
      }
    }
    ... on TeaserListBlock {
      teasers {
        ...Shown
      }
    }
    ... on TeaserSlotsBlock {
      teasers {
        ...Shown
      }
    }
    ... on TeaserGridFlexBlock {
      flexTeasers {
        teaser {
          ...Shown
        }
      }
    }
  }
  fragment Teasers on BlockContent {
    ...ShownIn
    ... on FlexBlock {
      blocks {
        block {
          ...ShownIn
        }
      }
    }
  }
`;

const ARTICLE_REVISION = /* GraphQL */ `
  fragment FullArticleRevision on ArticleRevision {
    title
    seoTitle
    preTitle
    lead
    publishedAt
    createdAt
    image {
      ...Picture
    }
    authors {
      role
      author {
        id
        name
      }
    }
    blocks(onlyDisplayed: false) {
      ...Blocks
    }
    teasers: blocks(onlyDisplayed: false) @include(if: $teasers) {
      ...Teasers
    }
  }
  ${BLOCKS}
  ${TEASERS}
`;

const PAGE_REVISION = /* GraphQL */ `
  fragment FullPageRevision on PageRevision {
    title
    seoTitle
    description
    publishedAt
    createdAt
    image {
      ...Picture
    }
    blocks(onlyDisplayed: false) {
      ...Blocks
    }
    teasers: blocks(onlyDisplayed: false) @include(if: $teasers) {
      ...Teasers
    }
  }
  ${BLOCKS}
  ${TEASERS}
`;

export const FETCH_ARTICLE = /* GraphQL */ `
  query FetchArticle(
    $id: String
    $slug: String
    $draft: Boolean!
    $teasers: Boolean = false
  ) {
    article(id: $id, slug: $slug) {
      id
      url
      hidden
      tags {
        id
        tag
      }
      published {
        id
        publishedAt
        ...FullArticleRevision @skip(if: $draft)
      }
      pending {
        id
        publishedAt
      }
      latest {
        id
        createdAt
        ...FullArticleRevision @include(if: $draft)
      }
    }
  }
  ${ARTICLE_REVISION}
`;

export const FETCH_PAGE = /* GraphQL */ `
  query FetchPage(
    $id: String
    $slug: String
    $draft: Boolean!
    $teasers: Boolean = false
  ) {
    page(id: $id, slug: $slug) {
      id
      url
      hidden
      tags {
        id
        tag
      }
      published {
        id
        publishedAt
        ...FullPageRevision @skip(if: $draft)
      }
      pending {
        id
        publishedAt
      }
      latest {
        id
        createdAt
        ...FullPageRevision @include(if: $draft)
      }
    }
  }
  ${PAGE_REVISION}
`;

export const FETCH_EVENT = /* GraphQL */ `
  query FetchEvent($id: String!) {
    event(id: $id) {
      id
      url
      name
      lead
      location
      status
      startsAt
      endsAt
      description
      tags {
        id
        tag
      }
    }
  }
`;

export const FETCH_AUTHOR = /* GraphQL */ `
  query FetchAuthor($id: String, $slug: String) {
    author(id: $id, slug: $slug) {
      id
      url
      name
      jobTitle
      bio
      links {
        title
        url
      }
      tags {
        id
        tag
      }
    }
  }
`;

export const FETCH_IMAGE = /* GraphQL */ `
  query FetchImage($id: String!) {
    image(id: $id) {
      id
      title
      description
      filename
      source
      license
      link
      width
      height
      tags
      url
      createdAt
    }
  }
`;

export const FETCH_TAG = /* GraphQL */ `
  query FetchTag($id: String, $tag: String, $type: TagType) {
    tag(id: $id, tag: $tag, type: $type) {
      id
      url
      tag
      type
      description
    }
  }
`;

export const NEWEST_ARTICLES = /* GraphQL */ `
  query NewestArticles($filter: ArticleFilter) {
    articles(filter: $filter, take: 10) {
      totalCount
      nodes {
        id
        url
        published {
          title
          publishedAt
        }
      }
    }
  }
`;
