# Phase 1.3 — Snap to Quote document intake

- Added multipart `POST /api/quotes/document-draft`, authenticated and gated to Growth/Team.
- Uploads are limited to one document and 10 MB; supported formats are JPEG, PNG, WebP, PDF, XLS/XLSX, and CSV.
- Image and PDF extraction uses AWS Textract; PDF jobs use a temporary encrypted S3 object that is deleted after processing.
- WebP is converted to PNG for Textract; spreadsheets and CSV files are converted to editable text.
- Documents with fewer than 20 extracted words are rejected; longer results are returned with a 2,000-character preview and full word count.
- Added a subscription-backed monthly upload counter capped at 50, separate from the Phase 1.2 AI draft allowance.
- The quote editor now lets a user upload a list, review/edit extracted text, then send that text to the existing AI draft endpoint.
- API and web TypeScript checks pass; Prisma schema validation and client generation pass.
- API suite passes: 205 tests across 20 files; document extraction tests cover CSV, Excel, short text, and unsupported types.
- Migration was not applied because PostgreSQL at `localhost:5432` is unreachable; AWS Textract credentials, region, and bucket are also unset in local `api/.env`.
- Implementation is already committed as `4029c78`; extraction tests are in `f532d71`.
