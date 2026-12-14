/**
 * The screen a parent lands on after leaving a bookshop.
 *
 * The obvious destination after "Not your bookshop?" is the bookshop
 * directory, and that was the first thing built. It is the wrong screen. A
 * parent who has just said "not your bookshop" is standing in a shop with a
 * QR code in front of them; handing them a browsable list of fourteen shops
 * asks them to find, by name, the shop they are already in.
 *
 * So this page does the one thing the directory cannot: it tells them to
 * point their camera at the code. There is no in-app scanner in this
 * codebase — the phone's own camera app is what reads a QR — so the page
 * does not offer a button that would pretend to open one. It shows the
 * instruction, explains that the phone will handle the rest, and keeps the
 * directory one quiet link away for the parent who has no code to hand.
 */

export default function ShopRescan() {
  return (
    <div className="enquiry-page enquiry-page--shop">
      <header className="shop-bar shop-bar--plain">
        <a className="shop-bar-back" href="/marketplace/bookshops" aria-label="Back to bookshops">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 18l-6-6 6-6" />
          </svg>
        </a>
        <div className="shop-bar-text">
          <strong className="shop-bar-name">Your bookshop</strong>
          <span className="shop-bar-context">Scan to switch shops</span>
        </div>
      </header>

      <div className="shop-rescan">
        <div className="shop-rescan-mark" aria-hidden="true">
          <svg viewBox="0 0 48 48" width="48" height="48" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M16 6H8a2 2 0 0 0-2 2v8" />
            <path d="M32 6h8a2 2 0 0 1 2 2v8" />
            <path d="M16 42H8a2 2 0 0 1-2-2v-8" />
            <path d="M32 42h8a2 2 0 0 0 2-2v-8" />
            <path d="M18 24h12" />
          </svg>
        </div>

        <h1 className="shop-rescan-title">Scan the bookshop’s code</h1>
        <p className="shop-rescan-lead">
          Point your phone’s camera at the QR code on the shop’s counter or poster.
          Your phone will offer to open it — tap that, and you’re back in the right shop.
        </p>

        <ol className="shop-rescan-steps">
          <li>
            <span className="shop-rescan-num" aria-hidden="true">1</span>
            <span>Open your phone’s <strong>camera</strong>.</span>
          </li>
          <li>
            <span className="shop-rescan-num" aria-hidden="true">2</span>
            <span>Hold it over the shop’s <strong>QR code</strong>.</span>
          </li>
          <li>
            <span className="shop-rescan-num" aria-hidden="true">3</span>
            <span>Tap the <strong>link</strong> that appears.</span>
          </li>
        </ol>

        <p className="shop-rescan-alt">
          No code to hand?{' '}
          <a href="/marketplace/bookshops">Browse all bookshops</a>
        </p>
      </div>
    </div>
  )
}
