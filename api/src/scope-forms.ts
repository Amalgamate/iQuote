// The scope registry: one definition per industry pack that drives the public
// request form, the AI drafting prompt, and the deterministic parser.
//
// This is deliberately a *configuration* layer, not a set of agents. A 2-core
// box running one 1.5B model cannot serve parallel specialists, so every scope
// shares a single drafting pipeline and differs only in:
//   - which fields the customer is asked for (kept to three required fields),
//   - what a "line" in the request means (a product, a job, a booking),
//   - how the deterministic parser reads the pasted text,
//   - the tone of the reply the business sends back.
//
// Correctness comes from the parser and from validateProposal, never from the
// model reasoning about prices. Anything the parser cannot match to the
// business's own catalogue is left unpriced and flagged.

export type ScopeFieldKind = 'text' | 'tel' | 'date' | 'number'

export type ScopeField = {
  /** Key used in the API payload and on the enquiry row. */
  key: string
  label: string
  placeholder: string
  kind: ScopeFieldKind
  required: boolean
  /** Shown under the input when there is room. */
  hint?: string
  /** Icon name understood by the web form. */
  icon: 'user' | 'phone' | 'pin' | 'calendar' | 'tag' | 'briefcase' | 'clock'
  /** Which enquiry column this field is stored in. */
  column: 'contactName' | 'phone' | 'location' | 'reference' | 'eventDate' | 'extra'
}

/** How the deterministic parser should read the free-text detail. */
export type ScopeParserKind =
  /** One item per line, "Title — 2 copies". Products, stock, print runs. */
  | 'item-list'
  /** One job or scope item per line, with labour/material shapes. Trades. */
  | 'job-list'
  /** A single described job with no itemisation. Call-outs, repairs, sessions. */
  | 'brief'

export type ScopeDefinition = {
  /** Matches IndustryPackDefinition.slug exactly. */
  slug: string
  /** Public URL segment: /request/<requestSlug>. */
  requestSlug: string
  /** Human name, used in headings and prompts. */
  label: string
  /** Plural noun for what the customer sends: "booklist", "job", "order". */
  requestNoun: string
  /** One line explaining the promise, shown on the form. */
  promise: string
  /** Verb for the submit button: "Send my booklist". */
  submitVerb: string
  /** Field set. Three required fields is the ceiling. */
  fields: ScopeField[]
  /** Label for the free-text detail box. */
  detailLabel: string
  detailPlaceholder: string
  /** Hint under the detail box. */
  detailHint: string
  /**
   * Never true. The detail box is the biggest drop-off on a public form, so it
   * is always optional; the server still requires detail *or* an attachment, so
   * an empty enquiry cannot be submitted.
   */
  detailRequired: boolean
  /** Sentence shown when the customer submits neither detail nor an attachment. */
  emptyRequestMessage: string
  /** Noun for a line on the quote: "title", "item", "job". */
  lineNoun: string
  /** Default unit when nothing better is known. */
  defaultUnit: string
  parser: ScopeParserKind
  /**
   * Extra catalogue fields the model may match on, beyond name/sku/isbn.
   * Kept narrow on purpose: a 1.5B model will over-match given the chance.
   */
  matchFields: Array<'name' | 'sku' | 'isbn' | 'barcode' | 'variant' | 'gradeLevel' | 'publisher'>
  /** Guidance for the reply the business sends. Two sentences max. */
  replyGuidance: string
  /** What the business typically needs to confirm before quoting. */
  confirmNote: string
  /** Icon name for the web form hero. */
  heroIcon: 'book' | 'tools' | 'wrench' | 'bolt' | 'sparkle' | 'bricks' | 'box' | 'pill' | 'plate' | 'car' | 'scissors' | 'needle' | 'printer' | 'calendar' | 'camera' | 'briefcase'
}

// Fields reused across scopes so the form stays consistent and short.
const NAME_FIELD: ScopeField = { key: 'contactName', label: 'Your name', placeholder: 'e.g. Jane Kamau', kind: 'text', required: true, icon: 'user', column: 'contactName' }
const PHONE_FIELD = (hint: string): ScopeField => ({ key: 'phone', label: 'Phone number', placeholder: 'e.g. 0712 345 678', kind: 'tel', required: true, hint, icon: 'phone', column: 'phone' })
const LOCATION_FIELD = (placeholder: string): ScopeField => ({ key: 'location', label: 'Location', placeholder, kind: 'text', required: true, icon: 'pin', column: 'location' })
const DATE_FIELD = (label: string, hint: string): ScopeField => ({ key: 'eventDate', label, placeholder: '', kind: 'date', required: false, hint, icon: 'calendar', column: 'eventDate' })

export const SCOPES: ScopeDefinition[] = [
  // ---------------------------------------------------------------- trades
  {
    slug: 'handyman',
    requestSlug: 'handyman',
    label: 'Handyman',
    requestNoun: 'job',
    promise: 'Describe the repair. We price the visit, labour and materials.',
    submitVerb: 'Send my job',
    fields: [
      NAME_FIELD,
      PHONE_FIELD('The handyman replies to this number with your quote.'),
      LOCATION_FIELD('e.g. Kilimani, Nairobi'),
    ],
    detailLabel: 'What needs doing?',
    detailPlaceholder: 'e.g. Kitchen tap dripping, bathroom door hinge loose, two shelves to fit',
    detailHint: 'A photo of the problem saves a visit. Attach one below if you have it.',
    detailRequired: false,
    emptyRequestMessage: "Tell us what needs doing, or attach a photo of the problem.",
    lineNoun: 'job',
    defaultUnit: 'hour',
    parser: 'job-list',
    matchFields: ['name'],
    replyGuidance: 'Acknowledge the job, say a site visit may be needed before the price is final, and ask for the one detail that matters most.',
    confirmNote: 'access to the property and whether materials are supplied',
    heroIcon: 'tools',
  },
  {
    slug: 'plumbing',
    requestSlug: 'plumbing',
    label: 'Plumbing',
    requestNoun: 'job',
    promise: 'Tell us the problem. We price the call-out, labour and parts.',
    submitVerb: 'Send my job',
    fields: [
      NAME_FIELD,
      PHONE_FIELD('The plumber replies to this number with your quote.'),
      LOCATION_FIELD('e.g. South B, Nairobi'),
    ],
    detailLabel: 'Describe the plumbing problem',
    detailPlaceholder: 'e.g. Burst pipe under the sink, water pooling in the yard. Also need the shower mixer replaced.',
    detailHint: 'Where is the leak or blockage, and how long has it been happening?',
    detailRequired: false,
    emptyRequestMessage: "Describe the plumbing problem, or attach a photo of it.",
    lineNoun: 'job',
    defaultUnit: 'hour',
    parser: 'job-list',
    matchFields: ['name'],
    replyGuidance: 'Say whether this sounds urgent, what the call-out covers, and ask for access details or a photo.',
    confirmNote: 'access to the water mains and the condition of the pipework',
    heroIcon: 'wrench',
  },
  {
    slug: 'electrical',
    requestSlug: 'electrical',
    label: 'Electrical',
    requestNoun: 'job',
    promise: 'Describe the fault or installation. We price labour, parts and testing.',
    submitVerb: 'Send my job',
    fields: [
      NAME_FIELD,
      PHONE_FIELD('The electrician replies to this number with your quote.'),
      LOCATION_FIELD('e.g. Kileleshwa, Nairobi'),
    ],
    detailLabel: 'Describe the electrical work',
    detailPlaceholder: 'e.g. Two sockets in the sitting room have stopped working. Also want six LED downlights fitted in the corridor.',
    detailHint: 'Mention anything that trips, sparks, or smells hot — that changes the urgency.',
    detailRequired: false,
    emptyRequestMessage: "Describe the electrical work, or attach a photo of the fault.",
    lineNoun: 'job',
    defaultUnit: 'hour',
    parser: 'job-list',
    matchFields: ['name'],
    replyGuidance: 'Note any safety concern first, then what the call-out covers, then ask for access or a photo of the board.',
    confirmNote: 'whether the supply can be isolated and the condition of the existing wiring',
    heroIcon: 'bolt',
  },
  {
    slug: 'cleaning',
    requestSlug: 'cleaning',
    label: 'Cleaning',
    requestNoun: 'clean',
    promise: 'Tell us the space. We price the visit and any add-ons.',
    submitVerb: 'Request my clean',
    fields: [
      NAME_FIELD,
      PHONE_FIELD('The cleaning team replies to this number with your quote.'),
      LOCATION_FIELD('e.g. Lavington, Nairobi'),
    ],
    detailLabel: 'What needs cleaning?',
    detailPlaceholder: 'e.g. 3-bedroom apartment, deep clean before moving in. Also two balconies and the windows.',
    detailHint: 'Room count and condition are the two things that move the price most.',
    detailRequired: false,
    emptyRequestMessage: "Tell us what needs cleaning and roughly how big the space is.",
    lineNoun: 'service',
    defaultUnit: 'visit',
    parser: 'brief',
    matchFields: ['name'],
    replyGuidance: 'Confirm the type of clean, say what the quote assumes, and ask for the room count or a photo.',
    confirmNote: 'room count, access, and any add-ons such as windows or carpets',
    heroIcon: 'sparkle',
  },
  {
    slug: 'construction',
    requestSlug: 'construction',
    label: 'Construction',
    requestNoun: 'project',
    promise: 'Share the scope. We price labour, materials and finishing.',
    submitVerb: 'Request my estimate',
    fields: [
      NAME_FIELD,
      PHONE_FIELD('The contractor replies to this number with your estimate.'),
      LOCATION_FIELD('e.g. Ruiru, Kiambu'),
    ],
    detailLabel: 'Describe the project',
    detailPlaceholder: 'e.g. Build a 3m x 4m boundary wall, 2.4m high, including foundation and plastering. Materials supplied by contractor.',
    detailHint: 'Attach drawings, a bill of quantities, or site photos if you have them.',
    detailRequired: false,
    emptyRequestMessage: "Describe the project, or attach the drawings or a bill of quantities.",
    lineNoun: 'item',
    defaultUnit: 'day',
    parser: 'job-list',
    matchFields: ['name'],
    replyGuidance: 'Say a site visit is needed before a firm price, outline what the estimate will cover, and ask for drawings or measurements.',
    confirmNote: 'measurements, drawings, and who supplies materials',
    heroIcon: 'bricks',
  },

  // ------------------------------------------------------------- products
  {
    slug: 'retail',
    requestSlug: 'order',
    label: 'Retail order',
    requestNoun: 'order',
    promise: 'Paste your order. We price every item and send it back.',
    submitVerb: 'Send my order',
    fields: [
      NAME_FIELD,
      PHONE_FIELD('The shop replies to this number with your quote.'),
      LOCATION_FIELD('e.g. Ngong Road, Nairobi'),
    ],
    detailLabel: 'Your order',
    detailPlaceholder: '1. Product name — 2 pcs\n2. Product name — 1 box\n3. …',
    detailHint: 'Copy straight from WhatsApp or a stock sheet — one item per line.',
    detailRequired: false,
    emptyRequestMessage: "Add the items you want, or attach your order list.",
    lineNoun: 'item',
    defaultUnit: 'item',
    parser: 'item-list',
    matchFields: ['name', 'sku', 'barcode', 'variant'],
    replyGuidance: 'Confirm the order was received, say what happens next, and ask only for what is genuinely missing.',
    confirmNote: 'product selection, quantity, and delivery address',
    heroIcon: 'box',
  },
  {
    slug: 'bookshop',
    requestSlug: 'booklist',
    label: 'Bookshop',
    requestNoun: 'booklist',
    promise: 'One list, one quote. We price every title and send it straight back.',
    submitVerb: 'Send my booklist',
    fields: [
      NAME_FIELD,
      PHONE_FIELD('The bookshop replies to this number with your quote.'),
      LOCATION_FIELD('e.g. Westlands, Nairobi'),
    ],
    detailLabel: 'Your booklist',
    detailPlaceholder: '1. Kiswahili Dadisi Gredi 4 — 1 copy\n2. Oxford Primary Maths 4 — 2 copies\n3. Longhorn English Learner\u2019s Book — 1',
    detailHint: 'Copy straight from WhatsApp, Excel or a school list — one item per line.',
    detailRequired: false,
    emptyRequestMessage: "Paste your booklist, or attach the file the school sent you.",
    lineNoun: 'title',
    defaultUnit: 'copy',
    parser: 'item-list',
    matchFields: ['name', 'isbn', 'sku', 'gradeLevel', 'publisher'],
    replyGuidance: 'Confirm the booklist was received, say the titles are being priced, and ask for the school or a clearer photo only if it is missing.',
    confirmNote: 'the exact edition, grade, and publisher of each title',
    heroIcon: 'book',
  },
  {
    slug: 'hardware',
    requestSlug: 'hardware-order',
    label: 'Hardware',
    requestNoun: 'order',
    promise: 'Paste your materials list. We price every item.',
    submitVerb: 'Send my order',
    fields: [
      NAME_FIELD,
      PHONE_FIELD('The hardware store replies to this number with your quote.'),
      LOCATION_FIELD('e.g. Thika Road, Nairobi'),
    ],
    detailLabel: 'Your materials list',
    detailPlaceholder: '1. Cement 50kg — 20 bags\n2. Iron sheets 3m — 12 pcs\n3. Nails 4-inch — 2 boxes',
    detailHint: 'Include sizes and gauge where you know them — they change the price.',
    detailRequired: false,
    emptyRequestMessage: "Paste your materials list, or attach the file you already have.",
    lineNoun: 'item',
    defaultUnit: 'piece',
    parser: 'item-list',
    matchFields: ['name', 'sku', 'barcode', 'variant'],
    replyGuidance: 'Confirm the list was received, note that quantities are being checked against stock, and ask for delivery details.',
    confirmNote: 'sizes, gauge, and delivery location',
    heroIcon: 'bricks',
  },
  {
    slug: 'pharmacy',
    requestSlug: 'medicine-order',
    label: 'Pharmacy',
    requestNoun: 'order',
    promise: 'Send your list. We confirm what is in stock and price it.',
    submitVerb: 'Send my list',
    fields: [
      NAME_FIELD,
      PHONE_FIELD('The pharmacy replies to this number to confirm stock.'),
      LOCATION_FIELD('e.g. Ngara, Nairobi'),
    ],
    detailLabel: 'What do you need?',
    detailPlaceholder: '1. Paracetamol 500mg — 2 packs\n2. Cough syrup 100ml — 1\n3. Blood pressure monitor — 1',
    detailHint: 'Attach a photo of the prescription if you have one. Never send personal medical details.',
    detailRequired: false,
    emptyRequestMessage: "Tell us what you need, or attach your list.",
    lineNoun: 'item',
    defaultUnit: 'pack',
    parser: 'item-list',
    matchFields: ['name', 'sku', 'barcode', 'variant'],
    replyGuidance: 'Confirm the list was received, say stock is being checked, and note that a pharmacist will confirm anything that needs a prescription.',
    confirmNote: 'stock availability and whether a prescription is required',
    heroIcon: 'pill',
  },
  {
    slug: 'restaurant',
    requestSlug: 'catering',
    label: 'Restaurant / catering',
    requestNoun: 'order',
    promise: 'Tell us the meal or event. We price the plates and setup.',
    submitVerb: 'Request my quote',
    fields: [
      NAME_FIELD,
      PHONE_FIELD('The restaurant replies to this number with your quote.'),
      DATE_FIELD('Date needed', 'Leave blank if it is for today.'),
    ],
    detailLabel: 'What do you need?',
    detailPlaceholder: 'e.g. Lunch for 40 people on Friday — rice, chicken, greens. Plus 40 bottles of water.',
    detailHint: 'Guest count and date are the two things that move the price most.',
    detailRequired: false,
    emptyRequestMessage: "Tell us the meal or event, or attach your guest list or menu brief.",
    lineNoun: 'item',
    defaultUnit: 'plate',
    parser: 'item-list',
    matchFields: ['name'],
    replyGuidance: 'Confirm the date and guest count, say the menu is being costed, and ask about delivery or setup if it is not clear.',
    confirmNote: 'guest count, date, and whether delivery or setup is needed',
    heroIcon: 'plate',
  },
  {
    slug: 'auto_repair',
    requestSlug: 'car-repair',
    label: 'Auto repair',
    requestNoun: 'job',
    promise: 'Describe the fault. We price inspection, labour and parts.',
    submitVerb: 'Send my job',
    fields: [
      NAME_FIELD,
      PHONE_FIELD('The garage replies to this number with your quote.'),
      LOCATION_FIELD('e.g. Industrial Area, Nairobi'),
    ],
    detailLabel: 'What is wrong with the vehicle?',
    detailPlaceholder: 'e.g. Toyota Fielder 2015. Grinding noise when braking, and the engine light is on.',
    detailHint: 'Make, model and year help us price parts correctly.',
    detailRequired: false,
    emptyRequestMessage: "Describe the problem with the vehicle, or attach a photo of it.",
    lineNoun: 'job',
    defaultUnit: 'job',
    parser: 'job-list',
    matchFields: ['name'],
    replyGuidance: 'Confirm the vehicle details, say an inspection may be needed before parts are priced, and ask for the registration or a photo.',
    confirmNote: 'make, model, year, and whether the vehicle can be driven in',
    heroIcon: 'car',
  },

  // ------------------------------------------------------- appointments
  {
    slug: 'salon',
    requestSlug: 'salon-booking',
    label: 'Salon',
    requestNoun: 'booking',
    promise: 'Pick your services. We confirm the price and the time.',
    submitVerb: 'Request my booking',
    fields: [
      NAME_FIELD,
      PHONE_FIELD('The salon replies to this number to confirm your slot.'),
      DATE_FIELD('Preferred date', 'We will confirm the exact time with you.'),
    ],
    detailLabel: 'Which services?',
    detailPlaceholder: 'e.g. Haircut and wash, plus a manicure',
    detailHint: 'Mention hair length or anything that affects timing.',
    detailRequired: false,
    emptyRequestMessage: "Choose the services you want, or tell us in your own words.",
    lineNoun: 'service',
    defaultUnit: 'job',
    parser: 'brief',
    matchFields: ['name'],
    replyGuidance: 'Confirm the requested services, say you will hold a slot, and ask for the preferred time.',
    confirmNote: 'the preferred time and anything that affects duration',
    heroIcon: 'scissors',
  },
  {
    slug: 'tailoring',
    requestSlug: 'tailoring',
    label: 'Tailoring',
    requestNoun: 'order',
    promise: 'Tell us the garment. We price the work and the fabric.',
    submitVerb: 'Request my quote',
    fields: [
      NAME_FIELD,
      PHONE_FIELD('The tailor replies to this number with your quote.'),
      DATE_FIELD('Date needed', 'Leave blank if there is no deadline.'),
    ],
    detailLabel: 'What are you having made?',
    detailPlaceholder: 'e.g. Two-piece suit, navy. I will bring my own fabric. Needed by the 20th.',
    detailHint: 'Attach a reference photo or a sketch if you have one.',
    detailRequired: false,
    emptyRequestMessage: "Describe the garment, or attach a reference photo or your measurements.",
    lineNoun: 'garment',
    defaultUnit: 'piece',
    parser: 'job-list',
    matchFields: ['name'],
    replyGuidance: 'Confirm the garment and deadline, say measurements are needed, and ask whether fabric is supplied.',
    confirmNote: 'measurements, fabric choice, and the deadline',
    heroIcon: 'needle',
  },
  {
    slug: 'printing',
    requestSlug: 'print-job',
    label: 'Printing',
    requestNoun: 'print job',
    promise: 'Tell us the print job. We price quantity, stock and finishing.',
    submitVerb: 'Request my quote',
    fields: [
      NAME_FIELD,
      PHONE_FIELD('The printer replies to this number with your quote.'),
      DATE_FIELD('Date needed', 'Leave blank if there is no deadline.'),
    ],
    detailLabel: 'What are we printing?',
    detailPlaceholder: 'e.g. 500 A5 flyers, full colour, double sided. Plus 100 business cards.',
    detailHint: 'Quantity, size and finishing are what move the price. Attach artwork if it is ready.',
    detailRequired: false,
    emptyRequestMessage: "Describe the print job, or attach the file to be printed.",
    lineNoun: 'print job',
    defaultUnit: 'set',
    parser: 'item-list',
    matchFields: ['name'],
    replyGuidance: 'Confirm the job and quantity, say artwork is being checked, and ask for the file if it has not been sent.',
    confirmNote: 'artwork readiness, paper stock, and finishing',
    heroIcon: 'printer',
  },
  {
    slug: 'events',
    requestSlug: 'event',
    label: 'Events',
    requestNoun: 'event',
    promise: 'Tell us the event. We price venue, catering and setup.',
    submitVerb: 'Request my quote',
    fields: [
      NAME_FIELD,
      PHONE_FIELD('The planner replies to this number with your quote.'),
      DATE_FIELD('Event date', 'Approximate is fine — we will confirm.'),
    ],
    detailLabel: 'Tell us about the event',
    detailPlaceholder: 'e.g. Wedding reception for 120 guests, garden setup, lunch service, decor and a DJ.',
    detailHint: 'Guest count, venue and date drive almost the whole price.',
    detailRequired: false,
    emptyRequestMessage: "Tell us about the event, or attach your requirements document.",
    lineNoun: 'item',
    defaultUnit: 'event',
    parser: 'item-list',
    matchFields: ['name'],
    replyGuidance: 'Confirm the event date and guest count, say a proposal is being prepared, and ask for the venue.',
    confirmNote: 'guest count, venue, date, and service requirements',
    heroIcon: 'calendar',
  },
  {
    slug: 'photography',
    requestSlug: 'photo-session',
    label: 'Photography',
    requestNoun: 'session',
    promise: 'Tell us the shoot. We price the session and the deliverables.',
    submitVerb: 'Request my quote',
    fields: [
      NAME_FIELD,
      PHONE_FIELD('The photographer replies to this number with your quote.'),
      DATE_FIELD('Session date', 'We will confirm availability.'),
    ],
    detailLabel: 'What are we shooting?',
    detailPlaceholder: 'e.g. Half-day wedding coverage, two locations, 200 edited photos and an album.',
    detailHint: 'Hours, location and deliverables decide the price.',
    detailRequired: false,
    emptyRequestMessage: "Tell us what we are shooting, or attach a mood board or brief.",
    lineNoun: 'item',
    defaultUnit: 'session',
    parser: 'job-list',
    matchFields: ['name'],
    replyGuidance: 'Confirm the date and type of shoot, say availability is being checked, and ask for the location.',
    confirmNote: 'date, hours, location, and the deliverables wanted',
    heroIcon: 'camera',
  },

  // ------------------------------------------- buyer-side institutions
  // These do not sell, they buy. Their "request" is a procurement ask, and the
  // draft is a supplier-side estimate they can circulate for approval.
  {
    slug: 'government',
    requestSlug: 'requisition',
    label: 'Public agency',
    requestNoun: 'requisition',
    promise: 'Submit your requisition. We price it against the catalogue.',
    submitVerb: 'Submit requisition',
    fields: [
      NAME_FIELD,
      PHONE_FIELD('Procurement replies to this number.'),
      LOCATION_FIELD('e.g. County HQ, Nakuru'),
    ],
    detailLabel: 'What is being requisitioned?',
    detailPlaceholder: '1. A4 copy paper — 40 reams\n2. Toner cartridge HP 85A — 6\n3. Office chairs — 10',
    detailHint: 'Reference the budget line or requisition number if you have one.',
    detailRequired: false,
    emptyRequestMessage: "List what is being requisitioned, or attach the requisition form.",
    lineNoun: 'item',
    defaultUnit: 'item',
    parser: 'item-list',
    matchFields: ['name', 'sku'],
    replyGuidance: 'Acknowledge the requisition, confirm it is being costed, and ask for the budget line or approval reference.',
    confirmNote: 'budget line, approval reference, and delivery point',
    heroIcon: 'briefcase',
  },
  {
    slug: 'ngo',
    requestSlug: 'programme-request',
    label: 'NGO',
    requestNoun: 'request',
    promise: 'Submit your programme request. We cost it against the catalogue.',
    submitVerb: 'Submit request',
    fields: [
      NAME_FIELD,
      PHONE_FIELD('Programme staff reply to this number.'),
      LOCATION_FIELD('e.g. Field office, Kisumu'),
    ],
    detailLabel: 'What does the programme need?',
    detailPlaceholder: '1. Exercise books — 500\n2. Solar lamps — 120\n3. Transport to site — 2 trips',
    detailHint: 'Mention the grant or project code so costs land in the right budget.',
    detailRequired: false,
    emptyRequestMessage: "Describe what the programme needs, or attach the concept note.",
    lineNoun: 'item',
    defaultUnit: 'item',
    parser: 'item-list',
    matchFields: ['name', 'sku'],
    replyGuidance: 'Acknowledge the request, confirm it is being costed, and ask for the project or grant code.',
    confirmNote: 'project code, quantities, and delivery site',
    heroIcon: 'briefcase',
  },
  {
    slug: 'university',
    requestSlug: 'department-request',
    label: 'University',
    requestNoun: 'request',
    promise: 'Submit a department request. We cost it against the catalogue.',
    submitVerb: 'Submit request',
    fields: [
      NAME_FIELD,
      PHONE_FIELD('Stores reply to this number.'),
      LOCATION_FIELD('e.g. Main campus, Eldoret'),
    ],
    detailLabel: 'What does the department need?',
    detailPlaceholder: '1. Lab coats — 30\n2. A4 paper — 20 reams\n3. Whiteboard markers — 24',
    detailHint: 'Include the department and the vote head if you know them.',
    detailRequired: false,
    emptyRequestMessage: "List what the department needs, or attach the request memo.",
    lineNoun: 'item',
    defaultUnit: 'item',
    parser: 'item-list',
    matchFields: ['name', 'sku', 'isbn'],
    replyGuidance: 'Acknowledge the request, confirm it is being costed, and ask for the department and vote head.',
    confirmNote: 'department, vote head, and collection point',
    heroIcon: 'briefcase',
  },
  {
    slug: 'school',
    requestSlug: 'school-request',
    label: 'School',
    requestNoun: 'request',
    promise: 'Submit a school request. We cost it against the catalogue.',
    submitVerb: 'Submit request',
    fields: [
      NAME_FIELD,
      PHONE_FIELD('The bursar replies to this number.'),
      LOCATION_FIELD('e.g. School name and town'),
    ],
    detailLabel: 'What does the school need?',
    detailPlaceholder: '1. Grade 4 science textbooks — 40\n2. Exercise books — 400\n3. Chalk boxes — 20',
    detailHint: 'Class and quantity matter most for textbooks.',
    detailRequired: false,
    emptyRequestMessage: "List what the school needs, or attach the requisition.",
    lineNoun: 'item',
    defaultUnit: 'item',
    parser: 'item-list',
    matchFields: ['name', 'sku', 'isbn', 'gradeLevel', 'publisher'],
    replyGuidance: 'Acknowledge the request, confirm it is being costed, and ask for the class or grade if it is unclear.',
    confirmNote: 'class or grade, quantities, and the collection point',
    heroIcon: 'book',
  },
  {
    slug: 'hospital',
    requestSlug: 'supplies-request',
    label: 'Health facility',
    requestNoun: 'request',
    promise: 'Submit a supplies request. We cost it against the catalogue.',
    submitVerb: 'Submit request',
    fields: [
      NAME_FIELD,
      PHONE_FIELD('Stores reply to this number.'),
      LOCATION_FIELD('e.g. Facility name and town'),
    ],
    detailLabel: 'What supplies are needed?',
    detailPlaceholder: '1. Examination gloves box of 100 — 20\n2. Antiseptic liquid 500ml — 12\n3. Digital thermometers — 5',
    detailHint: 'Include the store or department so the delivery lands correctly.',
    detailRequired: false,
    emptyRequestMessage: "List the supplies needed, or attach the store requisition.",
    lineNoun: 'item',
    defaultUnit: 'item',
    parser: 'item-list',
    matchFields: ['name', 'sku', 'barcode'],
    replyGuidance: 'Acknowledge the request, confirm stock is being checked, and ask for the store or department.',
    confirmNote: 'store or department, quantities, and the delivery point',
    heroIcon: 'pill',
  },
]

const bySlug = new Map(SCOPES.map((scope) => [scope.slug, scope]))
const byRequestSlug = new Map(SCOPES.map((scope) => [scope.requestSlug, scope]))

export function scopeBySlug(slug: string | null | undefined): ScopeDefinition | null {
  return slug ? bySlug.get(slug.trim().toLowerCase()) ?? null : null
}

export function scopeByRequestSlug(requestSlug: string | null | undefined): ScopeDefinition | null {
  return requestSlug ? byRequestSlug.get(requestSlug.trim().toLowerCase()) ?? null : null
}

/**
 * Which scope should this business's request form use? Explicit configuration
 * wins; otherwise we fall back to the pack whose matchKeywords appear in the
 * business type, and finally to retail (the safest generic product shape).
 */
export function resolveScopeForBusiness(input: {
  requestScope?: string | null
  businessType?: string | null
  serviceCategories?: string[]
}): ScopeDefinition {
  const explicit = scopeBySlug(input.requestScope)
  if (explicit) return explicit

  const haystack = [input.businessType ?? '', ...(input.serviceCategories ?? [])].join(' ').toLowerCase()
  if (haystack.trim()) {
    // Longest keyword wins so "bookshop" beats a generic "product" match.
    let best: { scope: ScopeDefinition; length: number } | null = null
    for (const scope of SCOPES) {
      const keywords = SCOPE_KEYWORDS[scope.slug] ?? []
      for (const keyword of keywords) {
        if (haystack.includes(keyword) && (!best || keyword.length > best.length)) {
          best = { scope, length: keyword.length }
        }
      }
    }
    if (best) return best.scope
  }
  return bySlug.get('retail') as ScopeDefinition
}

/** Kept in step with industry-packs.ts matchKeywords. */
const SCOPE_KEYWORDS: Record<string, string[]> = {
  handyman: ['handyman', 'home repair'],
  plumbing: ['plumb'],
  electrical: ['electric'],
  cleaning: ['clean'],
  construction: ['construction', 'contract'],
  retail: ['retail', 'product'],
  bookshop: ['book', 'stationery', 'bookshop'],
  hardware: ['hardware', 'ironmonger'],
  pharmacy: ['pharm', 'chemist', 'drug'],
  restaurant: ['restaurant', 'cater', 'food', 'cafe'],
  auto_repair: ['auto', 'garage', 'mechanic', 'car repair'],
  salon: ['salon', 'barber', 'beauty'],
  tailoring: ['tailor', 'fashion', 'sew'],
  printing: ['print'],
  events: ['event', 'wedding'],
  photography: ['photo'],
  government: ['government', 'ministry', 'agency', 'county', 'public sector'],
  ngo: ['ngo', 'non-profit', 'nonprofit', 'charity', 'foundation'],
  university: ['university', 'college', 'tertiary', 'campus'],
  school: ['school', 'academy', 'education institution'],
  hospital: ['hospital', 'clinic', 'health facility', 'medical centre'],
}

/** The public shape the web form needs. Deliberately excludes prompt internals. */
export function publicScopeSummary(scope: ScopeDefinition) {
  return {
    slug: scope.slug,
    requestSlug: scope.requestSlug,
    label: scope.label,
    requestNoun: scope.requestNoun,
    promise: scope.promise,
    submitVerb: scope.submitVerb,
    fields: scope.fields.map(({ key, label, placeholder, kind, required, hint, icon }) => ({ key, label, placeholder, kind, required, hint, icon })),
    detailLabel: scope.detailLabel,
    detailPlaceholder: scope.detailPlaceholder,
    detailHint: scope.detailHint,
    detailRequired: scope.detailRequired,
    lineNoun: scope.lineNoun,
    heroIcon: scope.heroIcon,
  }
}
