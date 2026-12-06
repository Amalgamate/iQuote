// The quotation PDF now lives in ./pdf (one renderer, five templates).
// This module is the stable import point for the download control. It must not
// statically import `@react-pdf/renderer`: everything that reaches it through
// here is on the workspace path, and the renderer is >2 MB. Use
// `QuotePdfDownloadButton` for new code.
export { default as QuotePdfDownloadLink } from './QuotePdfDownloadButton'

export type QuotePdfDownloadLinkProps = {
  quote: import('./QuoteDocument').QuoteDocumentData
  quoteId?: string
  publicToken?: string
  className?: string
  template?: import('./pdf/themes').TemplateKey | string | null
}
