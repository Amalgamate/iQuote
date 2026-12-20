# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- Owners and teams at small businesses who create and manage quotes, invoices, and day-to-day customer work.
- Business buyers who discover verified suppliers, issue requests for quotations (RFQs), compare proposals, and manage purchase orders.
- Suppliers who maintain a public profile, publish listings after verification, respond to invitations, and track applications and orders.
- iQuote administrators who verify suppliers and oversee marketplace activity.

## Product Purpose

iQuote brings business quoting and invoicing together with supplier discovery and procurement workflows. Success means buyers can source confidently and suppliers can manage their marketplace presence and opportunities without losing the records of what they applied to or delivered.

## Positioning

The confirmed product mechanism is a web workspace that connects everyday quoting and invoicing with a verified-supplier marketplace, RFQs, proposals, and purchase orders. Any claims about superior outcomes or customer adoption remain unvalidated.

## Operating Context

- The product serves small businesses in Kenya and the wider East African market; KES, Kenyan mobile numbers, and M-Pesa are present in existing workflows.
- Buyers and suppliers use separate, tenant-scoped workflows. Public supplier discovery and listings depend on supplier verification.
- Supplier discovery and applications are expected to work on desktop and mobile web.

## Capabilities and Constraints

- Existing marketplace capabilities include supplier verification, public supplier profiles and listings, buyer RFQs, supplier invitations and proposals, purchase orders, supplier subscriptions, and lead credits.
- Marketplace navigation is role-aware, with separate pages for RFQs, applications, invitations, listings, purchase orders, and settings. Supplier settings centralize profile verification and the existing public catalogue and booklist links/QR codes.
- Marketplace participation should retain free core access with optional supplier PRO subscriptions and lead credits. This is the owner-confirmed direction; exact pricing and entitlements still require validation.
- Transaction commissions are not part of the confirmed model.
- QR codes and share links should point to real, authorized public marketplace pages; they must not expose private RFQ or supplier data.
- Verified suppliers get stable first-party short links for their public catalogue and booklist request form; redirects preserve the existing `shop-qr` source attribution.
- Marketplace information remains scoped to the user's organisation unless explicitly public or shared through an existing workflow.

## Brand Commitments

- Product name: iQuote.
- Preserve the existing design system and established interface patterns unless a surface brief explicitly calls for a change.

## Evidence on Hand

- Existing implementation: `web/src/QuoteWorkspace.tsx`, `web/src/CatalogueQrPanel.tsx`, and the marketplace routes and models in `api/src/index.ts` and `api/prisma/schema.prisma`.
- Marketplace planning documents are available under `docs/marketplace/`; they describe intended workflows but are not evidence of customer validation.
- No confirmed customer outcome metrics or marketplace user research are present in the repository.

## Product Principles

- Make buyer and supplier tasks distinct and easy to reach.
- Keep public supplier visibility behind verification and explicit listing controls.
- Preserve a useful free path; charge only for optional supplier growth value already supported by the product.
- Keep marketplace actions auditable and organisation-scoped.
- Use clear, durable share links that resolve to real public pages.
