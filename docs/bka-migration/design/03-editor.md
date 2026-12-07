# Design 3 — The editor

How the agenda is operated in the We.Publish editor: navigation, the event list and validation
queue, the event editor, organisations and venues, and the review flow for people who cannot
publish.

Builds on [design 1 — the data model](01-data-model.md) and [design 2 — the API](02-api.md).
Constrained by [`../decisions.md`](../decisions.md). Produced with `/intent` and `/impeccable`;
design language per `/material-3`, implementation per `/material-ui-theming`
(see [working agreements](../decisions.md)).

The screens below were designed against the running editor, not inferred from source.

**State of the editor: built (slice F).** Everything below is built in `libs/event/editor`
(`@wepublish/event/editor`); `apps/editor` only wires the routes, the Agenda menu, the commands and
the dashboard card. The build choices are [D66](../decisions.md#d66--the-editor-role-files-and-publishes-its-own-events-agenda-admin-is-a-predefined-role) to [D93](../decisions.md#d93--taxonomy-screens-are-not-part-of-slice-f), all awaiting Karl's confirmation except
Karl's answers of 2026-10-24 in [D96](../decisions.md#d96--the-editor-role-holds-no-agenda-permission-for-now-and-karls-other-slice-f-answers): the predefined editor role holds no agenda permission for
now, Agenda-Admin stays as built, and seeing every event stays with admin and Agenda-Admin. Where the build departs from the text below, an **As built** note in that
section says so. In short:

| Screen | Route | Built as |
| --- | --- | --- |
| Event list (§3) | `/events` | house list with filters for search, organisation, venue, tags, status, publication, dates, end of run and review requested; Next date with "+N more dates"; ○ ◔ ◐ ● publication marks; review-queue filter and dashboard card ([D74](../decisions.md)–[D77](../decisions.md)) |
| Event editor (§4–§7) | `/events/create`, `/events/edit/:id` | article-editor shell: name and the four-block canvas, Metadata drawer with General, Dates, Pricing and Social Media kept in `?tab=`, one Save that sends only what changed, publish / publish at / unpublish, Ready for review and Withdraw request on `viewerCan`, Duplicate ([D79](../decisions.md)–[D86](../decisions.md)) |
| Organisations (§8) | `/organizations`, `/organizations/create`, `/organizations/edit/:id` | list-and-edit records; No members, Partner and From the migration markers for the cross-organisation readers; members and venues on the edit page ([D87](../decisions.md)) |
| Venues (§8) | `/venues`, `/venues/create`, `/venues/edit/:id` | list-and-edit records; private labelled by its effect; Ginto entry linked in the form, its data read-only in the aside ([D87](../decisions.md), [D88](../decisions.md), [D104](../decisions.md)) |

Not built, each recorded with its reason: History and Preview in the event top bar, Properties and
Tracking tabs, and autosave ([D83](../decisions.md), [D84](../decisions.md)); taxonomy screens, since
regions, audiences and affiliations stay read-only until slice G ([D93](../decisions.md#d93--taxonomy-screens-are-not-part-of-slice-f)); the
"Last synced" time ([D88](../decisions.md)). Event tags stay under Agenda as Tags rather than
under Content Blocks ([D74](../decisions.md)).

The screens were audited for accessibility on the running editor (§11, [D90](../decisions.md)).

---

## 1. Who uses this, and what for

Three people, with different needs. A screen designed for their average would serve none of them.

| | **Organiser** | **Agenda-Admin** | **Venue admin** |
| --- | --- | --- | --- |
| Who | Runs a theatre, festival or collective | Curates the whole agenda | Runs a venue others perform at |
| Volume | A handful of events a season | Hundreds | Tens |
| Frequency | A few times a year; relearns the form every time | Daily | Monthly |
| Can publish? | No ([D4](../decisions.md)) | Yes | Yes, for their venue |
| Needs | To get one event in, correctly, without help | To clear a queue fast | To know what is happening at their venue |

The organiser is the hard case and the one BKa served worst. They use this two or three times a
year, which makes every session a first session. They will not remember what "Durchgängig"
versus "Wiederkehrend" meant last time. Anything that relies on recall rather than recognition
will fail for them, every time.

The Agenda-Admin is the opposite: high volume, high familiarity, and every extra click costs them. The
same screen must not slow them down to help the organiser.

**As built.** The predefined editor role holds no agenda permission for now ([D96](../decisions.md#d96--the-editor-role-holds-no-agenda-permission-for-now-and-karls-other-slice-f-answers), Karl's call), so
organisers need a custom role that carries the event permissions; "Can publish? No" describes such
roles without `CanPublishEvent` and the dormant accounts of D8. Agenda-Admin is the predefined role `agenda-admin`. A venue admin publishes their own
organisation's events; for another organisation's event at their venue they get Ready for review
([D48](../decisions.md#d48--publishing-stays-with-the-organising-organisation)).

---

## 2. Navigation

`Events` in the sidebar becomes `Agenda`. It is the word BKa's own public page uses, and it is
distinguishable from an "event" in the analytics sense.

```
Agenda
├── Events            ← includes the validation queue
├── Organisations
├── Venues
└── Taxonomies        ← regions, audiences, affiliations (tags live under Content Blocks)
```

The entry is Venues, not "Places". *Place* is the database's word and *venue* is the domain's;
nobody running a theatre says "place". Vocabulary is part of the interface.

Each entry is permission-gated. An organiser with no cross-organisation permission sees Events and
Venues; Organisations and Taxonomies are administrative.

Scoping is strict ([D19](../decisions.md)): an organiser's event list contains only their own
organisation's events, plus the events they own ([D35](../decisions.md)), so a submitter from the
public form finds their own draft with no organisation at all. Someone with no membership and no
events of their own sees an empty list, and the empty state has to say why ("You are not a member
of any organisation yet") instead of the bare `Nothing to show`, which would imply the agenda itself
is empty.

**As built.** Agenda holds Events, Organisations, Venues and Tags (the event tags,
kept under Agenda rather than Content Blocks, [D74](../decisions.md#d74--the-agenda-editor-lives-in-libseventeditor-and-the-list-comes-first)). There is no Taxonomies entry ([D93](../decisions.md#d93--taxonomy-screens-are-not-part-of-slice-f)).
The section shows for `AGENDA_PERMISSIONS` (`apps/editor/src/app/agendaPermissions.ts`), not for a
tag permission alone. Organisations show for `CanUpdateOrganization` or a cross-organisation organisation permission;
Venues also for `CanGetEvents` and `CanCreateEvent` ([D87](../decisions.md#d87--organisations-and-venues-are-list-and-edit-records-gated-on-viewercan)). Tags need a tag permission and
`CanGetEvents` or `CanCreateEvent`, so an editor-only user sees no Agenda section ([D96](../decisions.md#d96--the-editor-role-holds-no-agenda-permission-for-now-and-karls-other-slice-f-answers), [D98](../decisions.md#d98--the-agenda-menu-needs-an-agenda-permission-and-event-tags-need-event-access)). The membership message shows only to
someone who has no organisation, cannot create events and cannot see every event; anyone who can
file events gets "No events yet" ([D77](../decisions.md#d77--empty-lists-say-why-and-organisers-who-cannot-publish-get-a-simple-stack)).

---

## 3. The event list

The list follows the house list pattern with no additions: title, `Filters` / `Columns`, a sortable
table, row actions, `N / page` with an entry count. Its structure is identical to Articles, Pages and
Authors.

```
Agenda › Events                                        [ + New event ]

 ⚑ Filters   ⊞ Columns

 │ Name              Next date        Venue          Organisation   Status      Publication
 │ ───────────────────────────────────────────────────────────────────────────────────────
 │ Qui-vive          Wed 26 May 19:00 Nuithonie      Equilibre      Confirmed   ● Published
 │                   +3 more dates
 │ Les Limbes        Fri 28 May 20:00 Th. Equilibre  Equilibre      Confirmed   ○ Draft
 │ INSÂN             Fri 30 Apr 20:00 Nuithonie      Equilibre      Sold out    ◐ Review requested
```

An earlier draft of this document put a tab strip above the table (`All / Awaiting review /
Drafts / Past`). That is not a We.Publish pattern: no list in the editor has one, and adding it
here would make the agenda the odd screen out. Existing machinery covers the same need:

- The validation queue is a filter: `Review requested` in the Filters panel, alongside
  organisation, venue, tag, status and date range. Editors already know where filters live.
- Discovery comes from the Dashboard. The editor's dashboard is configurable
  (`apps/editor/src/app/routes/dashboard/dashboardConfig.tsx`), and that is where a count belongs:
  *"3 events awaiting review"*, linking to the filtered list. This editor already surfaces pending
  work as a count on a dashboard card, not as a bespoke badge on one list.

Two column choices come from the domain:

**Next date, not start date.** A recurring event's `dateFrom` tells an editor little; they need to
know when it next happens. `+3 more dates` appears inline, not on hover.

**Two status columns, because BKa has two concepts.** `Status` is "is it still happening"
(confirmed / cancelled / postponed / sold out); `Publication` is "can the public see it". Articles
already show composite state chips (`Draft / Published`), so the second column uses the same chip
component and vocabulary. A cancelled event is still *published*, which is the whole point of
marking it cancelled.

**As built** ([D74](../decisions.md#d74--the-agenda-editor-lives-in-libseventeditor-and-the-list-comes-first), [D75](../decisions.md#d75--the-review-queue-is-a-filter-a-sort-and-a-dashboard-card-for-whoever-can-publish)). The columns are name, next date, venue, organisation, status,
publication, last date and last change. "+N more dates" is `upcomingOccurrenceCount` minus one, since
the count includes the next date ([D71](../decisions.md#d71--the-editor-list-filters-by-publication-review-and-last-date-and-lookups-by-id-use-reach)). Publication marks are ○ draft, ◐ review requested, ◔
scheduled and ● published. Turning on **Review requested** also sorts oldest first, and the dashboard
card links to `/events?review=1`, which shows the queue whatever filter the browser stored. The card
shows to holders of `CanGetEvents` who can publish, not only to the cross-organisation roles. Row
actions are Duplicate, Unpublish and Delete, each on the event's `viewerCan`. There is no export.

### 3.1 What the organiser sees instead

An organiser with three events does not need a table, filters, or pagination. Showing them the
Agenda-Admin's screen is the "design for the average user" failure.

When the result set is small and the user cannot publish, the list collapses to a simple stack:
each event, its next date, its state, and one obvious action. It keeps the same route and component,
with fewer affordances.

**As built** ([D77](../decisions.md#d77--empty-lists-say-why-and-organisers-who-cannot-publish-get-a-simple-stack)): the stack shows when the caller lacks `CanPublishEvent`, no filter is active,
and they have between 1 and 10 events. The editor role holds no event permission ([D96](../decisions.md#d96--the-editor-role-holds-no-agenda-permission-for-now-and-karls-other-slice-f-answers)), so only
custom organiser roles see it.

---

## 4. The event editor

The event editor is the article editor: a block canvas for the body, the Metadata drawer for
everything else, and the same top bar. An event is content, and We.Publish already has an editor for
content.

```
┌────────────────────────────────────────────────────────────────────────┐
│ ←  ○ Draft · Last saved 14:02   [Autosave ▢]  ⊞ Metadata  ⟲ History    │
│                                  👁 Preview  │  💾 Save  │ ☁ Publish    │
└────────────────────────────────────────────────────────────────────────┘

                              ＋
      ┌──────────────────────────────────────────────────┐
      │  Dirk Steffens — «Hoffnungslos optimistisch»      │   ← title block
      └──────────────────────────────────────────────────┘
                              ＋
      ┌──────────────────────────────────────────────────┐
      │  [rich text toolbar]                              │   ← description
      │  Der Wissenschaftsjournalist …                    │
      └──────────────────────────────────────────────────┘
```

BKa's description becomes a richtext block ([design 1](01-data-model.md) §7). Everything else
lives in Metadata, the same right-hand drawer with tabs and `Save & Close` that articles use.

The tabs come from We.Publish, not from BKa. An article has `General · Social Media · Properties ·
Comments · Tracking`; an event keeps the three that still apply and adds two for the domain:

| Tab | Holds | |
| --- | --- | --- |
| **General** | Name, print blurb, images *(published on Publish)*; status, organisation, venue, tags (max 3), audience *(live on save)* | *as articles: the main attributes plus the image* |
| **Dates** | Schedule type and the date editor (§5) | new |
| **Pricing** | Rates, special rate, ticketing link | new |
| **Social Media** | SEO title and description, social title, description and image; the same five fields as a page, but on the event rather than the revision ([design 1](01-data-model.md) §7.1) | unchanged |
| **Properties** | Key-value properties | unchanged |
| **Tracking** | Unchanged | unchanged |

Images sit in General because that is where an article puts *Image for Post*. A separate "Media"
tab would have been tidier in the abstract and less familiar in practice.
Publication state is not a tab: the top bar already owns it for every other content type, and
duplicating it inside Metadata would create two places to publish from.

Character counters are already the house pattern (`26/30`, `198/350`) and map directly onto BKa's
own limits: `name` 130, `printDescription` 256, description 6,400.

**As built** ([D84](../decisions.md#d84--the-event-editor-is-the-article-editors-shell-with-four-metadata-tabs-kept-in-the-address)). The top bar has the state chip, "Last saved", Metadata, Duplicate, Save and the
publication control. There is no Autosave, History or Preview: no event revision listing exists, and
the website's event page does not read drafts. The name is a fixed field above the canvas, not a
title block, because it is a column beside the blocks. The drawer has four tabs, kept in `?tab=`:
General (print blurb, images, status, venue, tags, audience, organisation, owner, show in print),
Dates, Pricing (prices, the special rate of [D67](../decisions.md#d67--events-keep-bkas-special-rate-as-a-nullable-enum), ticket link) and Social Media (slug,
SEO and social fields). Properties and Tracking are left out, because events have neither. The
organisation picker offers clearing only to the owner ([D92](../decisions.md#d92--only-the-events-owner-may-take-it-out-of-every-organisation)), and on a new event it lists your own
organisations and the owner is "You" ([D81](../decisions.md#d81--on-a-new-event-the-organisation-picker-offers-your-own-organisations-and-the-owner-is-you)).

### 4.1 Two kinds of save — not surfaced, by decision

[D24](../decisions.md) splits the event in two, so some fields go live on save and others wait for
Publish:

| | Goes live | Mutation |
| --- | --- | --- |
| Canvas: name, description blocks | on Publish | `updateEventContent` |
| General: print blurb, images | on Publish | `updateEventContent` |
| General: status, organisation, venue, tags, audience | immediately | `updateEvent` |
| Dates, Pricing, Social Media | immediately | `updateEvent` |

An earlier draft of this section proposed telling the organiser, with a note on the fact tabs reading
*"Changes here are live as soon as you save"*, on the grounds that a Draft chip beside a
Publish button promises nothing is live yet.

Karl decided against it: one Save button, no annotation, exactly as articles and pages behave.

That is the right call because events are not special here. `Article` already carries
`slug`, `shared`, `hidden`, `disableComments`, `paywallId` and `tags` on the entity
(`schema.prisma`), every one of them editable in the Metadata drawer and live the moment it is
saved, while the chip says Draft. `Page` is the same. The half-true chip is a platform-wide
property of We.Publish's revision model that the events port did not invent. Solving it in the
events editor alone would leave three content types behaving three different ways.

It is recorded here and left alone. When it is solved it should be solved once, for every
content type that has entity-level fields, which is all of them.

**As built** ([D83](../decisions.md#d83--one-save-sends-only-what-changed-and-a-partial-failure-keeps-what-was-not-saved)). One Save compares the form with what it loaded and sends only the changed
groups: `updateEvent` with the changed facts, `updateEventContent` when the name, print blurb, blocks
or images changed, and `updateImage` for each changed alt text. If one part fails, the others are
still sent, and the page says what was saved and keeps the rest dirty. Publish, Ready for review and
Withdraw save unsaved changes first. Alt text is `Image.description`, so unlike the rest of
General it is live on save, for every use of the image.

### 4.2 Blocks: the full article palette

The first design restricted the event canvas to richtext, image, embed and quote, on the grounds
that an event description is a paragraph or two. That restriction was built and then reversed.

Karl decided events take every block an article takes. The event editor passes the article
`BlockMap` to `BlockList`, and the API no longer checks block types in event content
([D70](../decisions.md#d70--event-content-takes-only-the-blocks-the-agenda-can-show), reversed). The description counter still counts rich text only.

---

## 5. The date editor

This is the hardest control. BKa gets it most wrong, and the organiser meets it twice a year.

BKa presents two radio cards, *Durchgängig* and *Wiederkehrend*, then, inside the second, a
dropdown offering *Daten und Uhrzeiten anpassen* or *Wöchentliche Wiederholung*. The real
structure is three modes, presented as two levels, with the distinction buried in a dropdown whose
label describes a mechanism rather than a situation.

The design offers three options on one level, each described by the situation it fits:

```
 When does it happen?

 ( ) Once, or over consecutive days
     A concert, a vernissage, a run of an exhibition
     ┌──────────────────────────────────────────────┐
     │ From  [09.03.2028]  [20:00]                   │
     │ To    [09.03.2028]  [22:00]                   │
     │ Doors open  [--:--]  (optional)               │
     └──────────────────────────────────────────────┘

 ( ) Every week on certain days
     An exhibition open Thursdays to Sundays
     ┌──────────────────────────────────────────────┐
     │ [M][T][W][T*][F*][S*][S*]                     │
     │ From  [01.04.2028]  [20:00]                   │
     │ To    [30.06.2028]  [22:00]                   │
     │ Doors open  [19:30]  (optional)               │
     │ → 39 dates, each 20:00–22:00                  │
     └──────────────────────────────────────────────┘

 ( ) On specific dates
     Several performances on dates you choose
     ┌──────────────────────────────────────────────┐
     │ ⠿ 1  [12.05.2028] [20:00]–[23:30] [19:00] 🗑 │
     │ ⠿ 2  [13.05.2028] [20:00]–[23:30] [19:00] 🗑 │
     │ + Add date            ⧉ Duplicate last        │
     └──────────────────────────────────────────────┘
```

The weekly mode has no separate start and end time fields ([D39](../decisions.md)). The times typed
beside From and To are the times of every sitting: each date runs from the From time to the To time,
into the next morning when the To time is earlier. The preview line repeats them so nobody has to
work that out. The mode cannot be saved with no day ticked ([D38](../decisions.md)); the inline
message says *"Pick at least one day"* at the day toggles rather than on save.

Four decisions shape the control:

**Describe the situation, not the mechanism.** "Every week on certain days" with an example tells
an organiser which one they are; "Wiederkehrend" asks them to work it out. Recognition over
recall is the principle behind the whole design for a twice-a-year user.

**Show the consequence before it is committed.** `→ 39 dates` updates live. A weekly rule across a
season silently produces dozens of occurrences, and the only honest moment to show that is before saving. It is also the cheapest way to catch a wrong end date.

**Duplicate last.** The explicit mode exists because someone types 8 performances at the same time
on consecutive evenings. Re-entering identical times eight times is the kind of drudgery that
makes people give up and enter one date instead, which is how BKa ends up with incomplete agenda
data. One button removes that chore.

**The two-year cap is explained where it is hit** ([D15](../decisions.md)). The message appears
inline at the point of entry instead of as a validation error on save: *"Dates can be set up to 23 October 2028. For a longer
run, add the later dates nearer the time."* A limit the user cannot see catches them out; one that
gives its reason can be planned around.

The date is `lastSchedulableDay(now)` from `@wepublish/event/schedule`, today's Zurich date two
years on (the example assumes today is 23 October 2026). The API counts that whole day
([D40](../decisions.md)), so the copy names no time: an event may end at any time up to 23:59 on it.
An end at midnight belongs to the next day and is refused.

**As built** ([D79](../decisions.md#d79--the-date-editor-takes-zurich-wall-clock-dates-and-times-and-never-expands-what-it-cannot-save)). Dates and times are native date and time inputs read as Zurich wall clock,
whatever the browser's zone. Each mode keeps its own values, so switching back loses nothing. An
explicit row whose end time is earlier than its start ends on the next day, and Duplicate last
moves the copy to the following day. New schedules start at 20:00–23:30. The count runs
`eventScheduleProblems` first and expands only a schedule with none, so an incomplete row or a year
still being typed never expands.

### 5.1 Reuse `ListInput`, and make it keyboard-reorderable

The repeatable row component already exists:
`libs/ui/editor/src/lib/atoms/listInput.tsx` (264 lines, `@dnd-kit`, with `arrayMove`, a drag
handle and a delete action). The agenda reuses it three times (explicit dates, prices, images)
instead of introducing a competing component.

Its one real defect is that it registers a single sensor:

```ts
const sensors = useSensors(
  useSensor(PointerSensor, { activationConstraint: { distance: 4 } })
)
```

Without a `KeyboardSensor`, rows cannot be reordered without a mouse. The drag handle carries an
`aria-label`, so it announces itself to a screen reader and then does nothing for anyone who
cannot drag. That is worse than an unlabelled control, because it advertises something it cannot
do.

The fix is two lines:

```ts
const sensors = useSensors(
  useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
  useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
)
```

The accessibility fix helps the whole editor: `ListInput` is also used by
`teaserGridBlock`, `teaserSlotsBlock` and `subscribeBlock` today, all equally mouse-only. It is worth
landing as its own change, ahead of and independent of this work.

Beyond the sensor, the component wants the polish the agenda will expose: a row index, a denser
layout for many rows, and a duplicate action (§5).

**Done** ([D78](../decisions.md)): `ListInput` registers the `KeyboardSensor`, announces moves in
the editor's language, keeps one tab stop per drag handle, and gained a row index, a dense layout,
Duplicate last, a custom Add label and a row limit. A numbered list names each row in its handle
and delete button ("Move entry 2", "Delete entry 2"), [D90](../decisions.md).

---

## 6. Images

BKa gives each image an ordered position, a main-image star, a caption and alt text. Design 1 §11.1
keeps caption on the join table so `Image.description` can stay alt text.

```
 Images
 ┌──────────────────────────────────────────────────────┐
 │ ⠿ [thumb] ★ Main                                  🗑 │
 │   Caption   [© Joana Magalhaes          ]  58/125    │
 │   Alt text  [                           ]   0/125 ⚠  │
 └──────────────────────────────────────────────────────┘
 + Add images
```

**Alt text is warned about, not enforced.** An empty alt field gets a quiet inline notice
explaining what it is for and who it serves. Blocking save would teach people to type `x`,
which is worse than an empty field because it fails screen reader users in a way nobody can see.
Caption and alt are visibly separate fields with distinct help text, because BKa users have been
trained by a single "Legende" field and will otherwise put the credit in both.

**As built** ([D80](../decisions.md#d80--event-images-caption-on-the-event-alt-text-on-the-image-one-main-image)). Each row has a Main image radio, a caption (125 characters, held by the
editor only) and an alt text. The alt text is the image's shared `Image.description`, and its help
says every article using the image shares it. An empty alt text warns and never blocks saving.

---

## 7. Ready for review

For a user without `CanPublishEvent` ([D4](../decisions.md)), the top bar's primary action is
Ready for review instead of Publish.

```
 ○ Draft · Last saved 14:02        👁 Preview │ 💾 Save │ ✓ Ready for review
```

Once pressed, the control shows a state instead of a repeatable action:

```
 ◐ Review requested · 2 days ago   👁 Preview │ 💾 Save │ ⟲ Withdraw request
```

Three things this gets right:

- It says what will happen. The confirmation names the recipients (*"Equilibre-Nuithonie will
  be notified that this event is ready to publish."*), so the organiser knows a message is being
  sent on their behalf, to whom, and why. No silent side effects.
- It is reversible. *Withdraw request* exists because people press buttons before they are
  ready. Undo is a right, not a feature.
- It is accurate about progress. The event stays a draft, and nothing about the state suggests it
  is live or queued for publication.

A user with `CanPublishEvent` never sees this control. A disabled or irrelevant button, kept only so
one component serves both roles, would add clutter and confuse them.

**Implementation note.** `useAuthorisation` returns `undefined` while roles load, so `!useAuthorisation(X)`
is `true` during that window and the button will flash for users who should never see it. Gate
on `=== false`. This is documented in
[`../research/wp-03-permissions-and-roles.md`](../research/wp-03-permissions-and-roles.md) and is
the kind of detail that ships unnoticed.

**As built** ([D85](../decisions.md#d85--ready-for-review-and-withdraw-request-follow-viewercan-and-name-who-can-publish), [D69](../decisions.md#d69--a-review-request-can-be-withdrawn), [D91](../decisions.md#d91--an-unavailable-action-says-why-and-stays-reachable)). The control follows the event's `viewerCan`, not the role:
Publish needs `viewerCan.publish`, which is false for a venue member on another organisation's event
even when they hold `CanPublishEvent`, so they get Ready for review. Nothing renders while `viewerCan`
is loading. The confirmation names who can then publish ("Equilibre can then check the event and
publish it", or the agenda team for an event with no organisation) and promises no notification,
because mail is slice E. Anyone who may edit the event may withdraw the request, and Withdraw request
shows next to Publish for someone who may publish ([D96](../decisions.md#d96--the-editor-role-holds-no-agenda-permission-for-now-and-karls-other-slice-f-answers)). When there is nothing new to send,
Ready for review stays focusable and says why.

---

## 8. Organisations and venues

Plain forms following the standard list-and-edit pattern, with no block canvas, because these are
records rather than content.

Organisations need one thing the generic pattern does not give. `partner`
([D11](../decisions.md)) controls print eligibility for every event the organisation runs, so it
is labelled by its effect instead of its name: *"Partner — events qualify for the print edition"*.

`partner` and `enabled` are shown as editable only to holders of `CanUpdateOtherOrganizations`; the
API refuses a member who changes them (`assertMayChangePrivilegedFields`, `libs/event/api/src/lib/organization/organization.service.ts:413-427`).
`partner`, `createdByMigration`, the post-office box and the member list are sensitive data
([D37](../decisions.md)): a member sees them for their own organisation, and only holders of
`CanGetOtherOrganizations` or `CanUpdateOtherOrganizations` see them for others. The same goes for the
filters on them.

**Memberless organisations are surfaced** ([D18](../decisions.md)). 315 of 781 (40%) have no
members, so notifications about their venues reach nobody. The list shows a `No members`
marker and offers a filter for it. Both need `CanGetOtherOrganizations` or
`CanUpdateOtherOrganizations`, since membership is sensitive data; the Agenda-Admin has them. BKa redirected that mail to a catch-all address so the problem
stayed invisible for years; making it visible is the point of D18.

Venues carry accessibility data from ProInfirmis ([D7](../decisions.md)), which is
read-only in the editor with a "Last synced" timestamp and a link to the Ginto entry. It is
synced data, and an editable field that silently loses its value on the next sync is worse than a
read-only one.

**As built** ([D87](../decisions.md#d87--organisations-and-venues-are-list-and-edit-records-gated-on-viewercan), [D72](../decisions.md#d72--organisation-tags-affiliations-and-contacts-are-public-and-written-through-the-organisation), [D88](../decisions.md#d88--proinfirmis-data-is-shown-read-only-without-a-sync-time)). The organisation form also edits categories (event tags, at most
3), memberships and discounts (affiliations) and up to six contacts, all public. Contacts belong to
the organisation; the event form has none. Members are managed on the edit page by holders of
`CanUpdateOtherOrganizations`. Both lists start on your own organisations, with a toggle. A refused
venue delete says how many upcoming events block it. The venue page shows the ProInfirmis entry
read-only with a link to Ginto, but without "Last synced", because `Place` has no sync timestamp yet.
Since [D104](../decisions.md#d104--ginto-is-read-through-the-wepublish-api-on-demand-cached-in-dragonfly)
the venue form links the Ginto entry itself (an autocomplete over `gintoEntries` in the Accessibility
section), and the aside shows what Ginto says about it, or that Ginto cannot answer right now.
There is no sync, so "Last synced" does not come.

API keys are not an agenda screen, but the agenda changes them ([D36](../decisions.md)). Built:
the generate panel has an organisation picker (`libs/ui/editor/src/lib/panel/apiTokenGeneratePanel.tsx`,
`organizationSelectPicker.tsx`) listing the creator's own organisations, or all of them for a holder
of `CanUpdateOtherOrganizations`. Once one is picked, the panel stops offering the cross-organisation
permissions and drops any already chosen, as the API would refuse them. The key list shows the key's
organisation, or "Platform key" (`apps/editor/src/app/routes/apiTokens/apiTokenList.tsx`).
It lists only the caller's own keys, or all keys to a holder of `CanGetAllApiTokens`; members do not
see their organisation's keys, and a key disabled by its creator leaving still shows as `Active`
([D41](../decisions.md)).

---

## 9. Expiry warnings

[D15](../decisions.md) caps dates at two years with no auto-extension, so an open-ended weekly
series eventually runs out. Silent expiry would drop an event from the public agenda with no
signal to anyone.

- The event list marks weekly series whose last date falls within 30 days: `Ends in 12 days`,
  counted in Zurich calendar days ([D76](../decisions.md)).
- There is no *Past* tab, since the list has no tabs (§3). The End of run filter offers *Ending
  within 30 days* and *Ended*, so lapsed events stay findable rather than lost.
- Extending is one action from the list: *Extend* opens the Dates tab with the end date focused
  (`/events/edit/:id?tab=dates&focus=dateTo`).

**As built** ([D76](../decisions.md#d76--ends-in-n-days-marks-weekly-series-only-in-zurich-calendar-days)). Single dates, consecutive-day runs and explicit date lists are never marked.
The count runs from the schedule's Last day, not from the last actual date, so it can be a few days
high; that is an open item in the decision log.

There is no email: a notification nobody asked for, about an event that still has a month to run, trains
people to ignore notifications.

---

## 10. States that are not the happy path

The states BKa handles poorly, and what each should say.

| State | What it shows |
| --- | --- |
| No events yet | What the agenda is for, and one `Create your first event` action |
| No search results | The query and a way to clear it; never a bare "Nothing to show" |
| Empty review queue | *"Nothing waiting for review"*, worded as an achievement rather than an error |
| Organisation with no venues | Explains that events need a venue, links to creating one |
| Save failed | What failed, what was kept, and what to do; a failed save never loses the draft |
| No permission | Why the action is unavailable and who to ask, not a disabled button with no tooltip |
| Loading a 12,374-occurrence event | Paginated occurrence preview; never render them all |

The current Events list shows `Nothing to show` for a feature with zero rows, which tells a
first-time user nothing. Every state above has to do better than that.

**As built**, row by row: the empty list explains itself and offers *Create your first event*
([D77](../decisions.md)); no search results show the query and *Clear filters*; the empty queue
reads *Nothing waiting for review*; an organisation with no venues links to creating one; a failed
or partly failed save says what was saved, what was not and why, and keeps the input
([D83](../decisions.md)), and a long organisation or venue form that fails validation says so at
the top; a read-only event, organisation or venue names who can change it, and an unavailable
Publish or Ready for review stays focusable and gives its reason ([D91](../decisions.md)); the
occurrence list pages 20 dates at a time.

---

## 11. Accessibility

A product that catalogues wheelchair access has to be accessible itself.

- Every control reachable and operable by keyboard, including row reordering (§5.1).
- The date editor is a fieldset with a legend; the weekday toggles are checkboxes with real labels,
  not unlabelled buttons.
- Live counts (`→ 39 dates`) and the review state announce via `aria-live`.
- Alt text is encouraged with a reason, never auto-filled (§6).
- Status is never colour alone: the `●` / `○` / `◐` marks carry it too, which also survives the
  dark/light theme switch the editor already has.

**Audited** on 2026-10-23 against the running editor ([D90](../decisions.md)): every point above
holds, and the findings in agenda code were fixed: the tags filter label, a level-one heading in
the event editor, the Metadata drawer's name, autocomplete option lists that fell outside the modal
drawer's accessibility tree, row names in numbered lists, an unreachable reason on a disabled
Publish ([D91](../decisions.md)), and a top-of-form warning when a long form fails validation. Five
findings belong to the shell every screen shares (primary-button contrast, no `main` landmark,
the sidebar list markup, an unnamed status dot, unnamed row actions) and are listed in D90 for a
change of their own.

---

## 12. What has to be built

| | Why | Status |
| --- | --- | --- |
| `KeyboardSensor` on `ListInput` | Two lines; fixes the whole editor, not just the agenda (§5.1) | built |
| `ListInput` polish | Row index, denser rows, duplicate action | built |
| The date editor | No equivalent anywhere in the editor; the only new control | built |
| Per-entity block allow-list | If it does not already exist (§4.1) | built, then removed: events take every block (§4.2) |
| Review-state top-bar control | New, but small | built |
| Dashboard card for the review queue | Extends the existing configurable dashboard | built |

Everything else is reused unchanged: the list pattern with Filters and Columns, the block canvas,
the Metadata drawer, `ListInput`, the image picker, character counters, status chips and the
publication controls. The agenda should look like a part of this editor that was always there.

---

## 13. Open questions

1. **Is `Agenda` the right nav label?** It matches BKa's public vocabulary but is new to
   We.Publish, and other media adopting this ([D14c](../decisions.md)) may call it something else.
2. *(Resolved in [D70](../decisions.md): it needed no framework addition. `BlockList` takes the
   block map as a prop. The restriction was later reversed: the event editor passes the article
   block map and the API accepts every block, §4.2.)*
3. *(Resolved in [D19](../decisions.md): no. An organiser sees only their own organisation's events;
   seeing others requires the cross-organisation permissions that Agenda-Admin carries.)*
4. *(Resolved in [D40](../decisions.md): whole day. The API counts the whole Zurich calendar day the
   copy names.)*
5. **History and Preview for events.** History needs an event revision listing and a restore
   mutation; Preview needs the website's event page to read drafts ([D84](../decisions.md#d84--the-event-editor-is-the-article-editors-shell-with-four-metadata-tabs-kept-in-the-address)).
6. **Where taxonomy screens go, and when** ([D93](../decisions.md#d93--taxonomy-screens-are-not-part-of-slice-f)), and whether event tags should move under Content
   Blocks as §2 first proposed ([D74](../decisions.md#d74--the-agenda-editor-lives-in-libseventeditor-and-the-list-comes-first)).
7. **The half-true Draft chip** (§4.1) stays a platform-wide question for every content type with
   entity-level fields.

The build's other questions for Karl are listed in the decision log under
[Raised by the slice F build](../decisions.md#raised-by-the-slice-f-build).

---

Next: [design 4 — migration and compatibility](04-migration.md).
