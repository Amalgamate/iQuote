import PublicNav, { MarketplaceSubNav } from './PublicNav'

/**
 * The marketplace header.
 *
 * This used to be its own bar — a separate logo, a separate set of links and
 * its own search field — which is why moving between the marketing site and
 * the marketplace felt like moving between two products.
 *
 * It is now the shared `PublicNav` plus the marketplace sub-navigation, so
 * the top bar is identical on every public page and the marketplace keeps its
 * own links one row below.
 */

type Props = {
  /** Called instead of navigating to the sign-in page. */
  onSignIn?: () => void
}

export default function MarketplaceTopNav({ onSignIn }: Props) {
  return (
    <>
      <PublicNav market onSignIn={onSignIn} />
      <MarketplaceSubNav />
    </>
  )
}
