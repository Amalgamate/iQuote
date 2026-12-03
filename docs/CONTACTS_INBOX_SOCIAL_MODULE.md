# Contacts, Inbox, and Social module

## Product direction

Build one relationship system with three connected workspace areas:

1. **Contacts** is the business directory and relationship record.
2. **Inbox** is the team's shared place to read, assign, and answer conversations.
3. **Marketing** manages social posts and campaigns, then ties measurable traffic and enquiries back to the contact and resulting business outcome.

Keep those as distinct jobs. A post calendar is not a message inbox, and a notification is not a conversation. Connect them through contact, campaign, and activity records.

## What iQuote has today

- `Customer` and `Supplier` are separate organisation-owned records. Neither has a general contact category or a shared identity record.
- Quote conversations are stored in `QuoteMessage` and attached to a quote. The public quote page is already a real customer-to-business message channel.
- `Notification` records are user-facing alerts, mostly tied to quote events. They are polled by the current notification popover.
- WhatsApp pairing is implemented through Baileys. Inbound messages are processed only when the assistant is enabled; assistant history is stored as a JSON array per phone number, without per-message delivery state, assignment, or a durable conversation record.
- Marketplace supplier invitations have an inbox-like UI, but represent RFQ opportunities rather than direct messages.
- There are no Facebook/Instagram connection, post scheduler, campaign, or ad attribution models in the current schema.

## Navigation

Use one consistent sidebar hierarchy with collapsible groups:

```text
Workspace
  Overview
  Quotes
  Contacts
    All contacts
    Customers
    Suppliers
    Leads
    Partners
    Categories
  Inbox                          unread badge
    All conversations
    Quote conversations
    WhatsApp
    Social messages
    Marketplace requests
    Assigned to me
  Marketing
    Posts & calendar
    Campaigns & ads
    Attribution
  Jobs
  Finance
  Reports
  Settings
```

On narrow screens, keep Contacts, Inbox, and Marketing as the primary destinations. Put their subviews in an in-page segmented selector. Keep the global notification bell, but make each alert link to its actual contact, conversation, quote, or campaign.

## Contacts design

Make `Contact` the shared identity and keep existing `Customer` and `Supplier` business records during migration. Add optional unique `contactId` links from those existing records to the new contact record. Quotes, invoices, purchase orders, and restocking can keep their current foreign keys, avoiding a risky rewrite.

Recommended records:

- `Contact`: organisation, display name, company, primary email/phone, normalized email/phone, owner, lifecycle status, source, first/last interaction, notes, archive state.
- `ContactRole`: many-to-many roles such as customer, supplier, lead, partner, and other. A business can be both customer and supplier.
- `ContactCategory`: organisation-defined categories with name, colour, and system/custom marker. Examples: School, Wholesale, Printer, Book distributor, Walk-in, Website lead.
- `ContactCategoryMembership`: contact-to-category join. Do not store arbitrary category names in each contact row; that creates spelling variants and makes filtering unreliable.
- `ContactIdentity`: channel-specific IDs such as email address, phone number, Instagram handle, Page-scoped ID, or marketplace account. Preserve the channel and verification status; never treat a social handle as a verified email or phone.
- `ContactActivity`: durable timeline events for quote sent/viewed/approved, invoice paid, message received, RFQ submitted, campaign enquiry, note, and assignment.

Contact detail should have a summary, roles and categories, contact methods and consent, owner, notes, linked quotes/jobs/invoices/RFQs, and one chronological activity timeline. Use a merge workflow for duplicates. Auto-link only when an identifier is an unambiguous match; otherwise show a possible duplicate for review.

## Shared inbox design

### Core records

- `ChannelConnection`: provider, organisation, account/page/number IDs, encrypted token or credential reference, scopes, health, last sync, and reconnect state.
- `Conversation`: organisation, channel, external thread ID, contact, subject/preview, open/closed/snoozed state, assigned user, unread count, last activity, optional quote/job/RFQ/campaign links, and source metadata.
- `ConversationMessage`: conversation, provider message ID, inbound/outbound/system direction, content, attachment metadata, sent/delivered/read/failed state, provider timestamp, idempotency key, and author.
- `ConversationEvent`: assignment, status, note, category, handoff, and automation events for the timeline.
- `InboxNotification`: recipient, event, conversation, read time, and delivery state. Keep this separate from customer-visible messages.

Use provider adapters behind one interface: `verifyWebhook`, `normalizeInbound`, `send`, `markRead`, and `syncHealth`. Every inbound webhook must be signature-checked, idempotent, and stored before automation runs. Keep provider IDs and raw webhook event IDs so retries do not create duplicate messages.

### Inbox workspace

- Left rail: channel filters, assigned-to-me, unread, open, snoozed, and saved views.
- Conversation list: contact, channel icon, latest message, timestamp, unread count, assignee, and linked quote/lead state.
- Conversation pane: durable message history, reply composer, attachment preview, internal notes, and handoff controls.
- Contact/context pane: category, source/UTM trail, linked business records, prior conversations, and next actions such as create quote or open RFQ.
- Team controls: assign, mention, internal note, close/reopen, snooze, and collision warning when two people are replying.
- AI assistance: suggested classification, response draft, summary, and quote draft grounded in the shop's real catalogue. Show source/context, let a person edit, and keep the action and sending policy explicit. Do not let an AI draft silently become a sent quote or a customer promise.

### Channel rollout

1. **Quote conversations**: import `QuoteMessage` threads into the inbox projection and send through the existing quote-message endpoint.
2. **WhatsApp**: create durable message rows and threads first; save every inbound message even when the AI assistant is off. Keep the current QR/Baileys path behind a channel adapter while evaluating the official WhatsApp Business Platform path for production. Baileys uses the WhatsApp Web protocol rather than Meta's supported Business Platform API, so do not make it the only long-term inbox transport.
3. **Marketplace requests**: show RFQ invitations, proposals, disputes, and purchase-order events as contextual work items. Preserve them as typed events; do not pretend they are direct-message conversations.
4. **Facebook Messenger and Instagram messages/comments**: add provider connections and webhooks only after the Meta app, OAuth permissions, review, and business asset setup are ready.
5. **Email and web chat**: add after identity resolution, threading, delivery state, and consent are working across the first channels.

## Social publishing and ad trail

Social publishing belongs under **Marketing**, connected to Inbox and Contacts:

- Posts & calendar: drafts, media, channel-specific previews, scheduled/published/failed status, and the canonical post ID and URL returned by each network.
- Engagement: comments, mentions, and direct messages appear in Inbox with the originating post linked.
- Campaigns & ads: connect an ad account, show spend/reach/click metrics and campaign/ad IDs, and let the business build a trackable destination URL for its quote or bookshop RFQ form.
- Attribution: persist first-touch and latest-touch source, medium, campaign, content, click IDs/referral IDs, landing URL, and timestamp on the enquiry/contact. Link the trail to RFQ, quote, approval, invoice, and payment so owners can see `ad → visit → request → quote → approved → paid`.
- Reporting: separate provider-reported aggregate metrics from iQuote's own attributed outcomes. Label attribution as first-touch, last-touch, or multi-touch and show the selected rule; do not imply ad platforms provide perfect person-level attribution.

Use UTM parameters and signed iQuote campaign links as the first reliable attribution layer. If the owner opts in and the applicable consent/legal requirements are satisfied, a later phase can send conversion events to platform APIs. Do not send names, emails, phone numbers, quote contents, or other identifiable client records to an ad platform by default.

## Notifications and operational rules

- An unread conversation increments the inbox count; a user alert points to the conversation. Reading the conversation clears its unread state for that user, independently of other users.
- Quote approval, payment, assignment, and channel failure remain typed events and can notify selected team members. Avoid producing two alerts for the same event.
- Add per-user channel notification preferences, quiet hours, push/email controls, and escalation for unassigned urgent conversations.
- Retain retryable delivery state and a failed-message queue. Show disconnected channels and webhook errors as clear workspace actions, not as empty inboxes.
- Keep organisation scoping on every query. Encrypt provider credentials, record consent/opt-out and the source of consent, support export/deletion, and retain only the message/media data needed for the business purpose.

## Build sequence

1. **Contacts foundation**: canonical contacts, roles, custom categories, safe backfill/link to current customers and suppliers, unified list/detail, search, duplicate review, and a linked-record activity timeline.
2. **Inbox foundation**: thread/message/event schema, team assignment and unread state, then quote conversations as the first adapter. Import current quote chat without changing the public quote experience.
3. **WhatsApp inbox**: persist raw normalized messages before assistant handling; show channel health, attachments, agent/human replies, and handoff. Decide supported transport before presenting it as a production-grade shared inbox.
4. **Attribution links**: capture UTM and campaign metadata on public enquiry/quote entry, then connect the trail to contacts and paid outcomes.
5. **Meta publishing and messaging**: build OAuth onboarding, selected page/professional account connections, review-ready permissions, webhooks, post calendar, Messenger/Instagram conversations, and Insights after Meta app setup and approval.
6. **Broader channels and automation**: email/web chat, SLAs, saved views, routing, and carefully governed automation.

## Integration prerequisites and limits

There is no Meta app or social account connection in the current iQuote code. Live Facebook/Instagram publishing, messages, comments, and ad metrics need an owner-authorized Meta app integration, OAuth redirect setup, business assets, permissions, webhook subscriptions, and any required App Review/Advanced Access. Meta documents separate permissions and access gates for messaging, insights, and ads; plan the setup as a real onboarding step, not a fake connected toggle.

The Ads Insights API returns aggregate performance reporting by ad account, campaign, ad set, or ad. Pair it with iQuote's own UTM/referral capture to connect a click path to a submitted RFQ or quote; do not claim Ads Insights alone identifies which named person converted.

WhatsApp's Business Platform terms and allowed automation are provider-controlled and may change. Keep channel adapters swappable and validate the precise customer-service use before enabling automated AI replies through a Meta-hosted transport.

## References

- [Meta Messenger webhooks](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/webhooks-for-messenger/)
- [Meta Instagram webhooks and access requirements](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/webhooks-for-instagram)
- [Meta Ads Insights API](https://developers.facebook.com/docs/marketing-api/insights/)
- [Meta Insights API access overview](https://developers.facebook.com/docs/insights/overview/)
- [WhatsApp Business Platform](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview/)
- [WhatsApp Business Solution Terms](https://www.whatsapp.com/legal/business-solution-terms/)
- [Baileys project documentation](https://github.com/WhiskeySockets/Baileys)
