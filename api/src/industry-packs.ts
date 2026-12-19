import { matchIndustryPack } from './industry-match.js'

export type StarterServiceItem = {
  name: string
  category: string
  kind: 'SERVICE' | 'PRODUCT'
  description: string
  unit: string
  sku?: string
  isbn?: string
  publisher?: string
  subcategory?: string
  supplierName?: string
  supplierSku?: string
  costPrice?: number
  imageUrl?: string
  gradeLevel?: string
  variant?: string
  barcode?: string
  defaultPrice?: number
  /**
   * Set on catalogue-shelf entries — a PRODUCT starter that exists only to declare an
   * extra category for the pack. It shows in the category list (catalogueCategoriesForPack)
   * but is not seeded into a new workspace's price book, because starter items are the
   * pack's own services; a shelf entry is just a container for the owner's products.
   */
  catalogueOnly?: boolean
}

export type StarterQuoteTemplate = {
  name: string
  description: string
  workflow: string
  lineItems: Array<{ description: string; unit: string }>
  defaultNotes: string
  defaultTerms: string
}

export type IndustryPack = { services: StarterServiceItem[]; templates: StarterQuoteTemplate[] }

export type IndustryPackDefinition = IndustryPack & { slug: string; name: string; matchKeywords: string[] }

const packMetadata: Array<{ slug: string; name: string; matchKeywords: string[] }> = [
  { slug: 'handyman', name: 'Handyman / home repair', matchKeywords: ['handyman', 'home repair'] },
  { slug: 'plumbing', name: 'Plumbing', matchKeywords: ['plumb'] },
  { slug: 'electrical', name: 'Electrical', matchKeywords: ['electric'] },
  { slug: 'cleaning', name: 'Cleaning & maintenance', matchKeywords: ['clean', 'janitorial', 'fumigation', 'pest control', 'landscaping', 'gardening', 'laundry'] },
  { slug: 'construction', name: 'Construction & contracting', matchKeywords: ['construction', 'contract', 'civil works', 'roadworks', 'building works'] },
  { slug: 'retail', name: 'Retail & product sales', matchKeywords: ['retail', 'product', 'supermarket', 'minimart', 'duka', 'shop'] },
  { slug: 'bookshop', name: 'Bookshop / Stationery', matchKeywords: ['book', 'stationery', 'bookshop'] },
  { slug: 'hardware', name: 'Hardware Store', matchKeywords: ['hardware', 'ironmonger'] },
  { slug: 'pharmacy', name: 'Pharmacy / Chemist', matchKeywords: ['pharm', 'chemist', 'drug'] },
  { slug: 'restaurant', name: 'Restaurant / Catering', matchKeywords: ['restaurant', 'cater', 'food', 'cafe'] },
  { slug: 'auto_repair', name: 'Auto Repair / Garage', matchKeywords: ['auto', 'garage', 'mechanic', 'car repair'] },
  { slug: 'salon', name: 'Salon / Barbershop', matchKeywords: ['salon', 'barber', 'beauty'] },
  { slug: 'tailoring', name: 'Tailoring / Fashion', matchKeywords: ['tailor', 'fashion', 'sew'] },
  { slug: 'printing', name: 'Printing Services', matchKeywords: ['print'] },
  { slug: 'events', name: 'Event Planning', matchKeywords: ['event', 'wedding'] },
  { slug: 'photography', name: 'Photography', matchKeywords: ['photo'] },
  // Buyer-side institutions. These unlock the institutional procurement modules
  // (requisitions, budgets, approvals) instead of supplier service packs.
  { slug: 'government', name: 'Government / Public agency', matchKeywords: ['government', 'ministry', 'agency', 'county', 'public sector'] },
  { slug: 'ngo', name: 'NGO / Non-profit', matchKeywords: ['ngo', 'non-profit', 'nonprofit', 'charity', 'foundation'] },
  { slug: 'university', name: 'University / College', matchKeywords: ['university', 'college', 'tertiary', 'campus'] },
  { slug: 'school', name: 'School / Academy', matchKeywords: ['school', 'academy', 'education institution'] },
  { slug: 'hospital', name: 'Hospital / Health facility', matchKeywords: ['hospital', 'clinic', 'health facility', 'medical centre', 'healthcare', 'health care', 'dispensary', 'nursing home'] },
  // Logistics stack. Order matters for the fallback path, and these keywords are
  // deliberately specific so "event transport" resolves to transport, not events.
  { slug: 'movers', name: 'Movers and Packers', matchKeywords: ['mover', 'packers', 'moving company', 'relocation', 'house move', 'office move'] },
  { slug: 'transport', name: 'Transport and Haulage', matchKeywords: ['transport', 'haulage', 'logistics', 'trucking', 'freight transport', 'distribution', 'delivery company', 'lalamove', 'boda', 'supply chain', 'warehousing'] },
  { slug: 'courier', name: 'Courier and Last-Mile Delivery', matchKeywords: ['courier', 'last mile', 'last-mile', 'parcel', 'dispatch rider', 'same day delivery'] },
  { slug: 'freight', name: 'Freight Forwarding and Clearing', matchKeywords: ['freight forwarder', 'forwarding', 'clearing', 'customs', ' clearing agent', 'shipping line', 'import export', 'cargo'] },
  // Service businesses observed in production but landing on the generic pack.
  { slug: 'healthcare', name: 'Healthcare Providers', matchKeywords: ['healthcare provider', 'doctor', 'physician', 'physio', 'dentist', 'dental', 'optometrist', 'veterinary', 'vet', 'physiotherapy'] },
  { slug: 'water', name: 'Water Solutions', matchKeywords: ['water', 'borehole', 'drilling', 'plumbing contractor', 'water treatment', 'water pump', 'purification'] },
  { slug: 'creative', name: 'Creative and Design Studio', matchKeywords: ['creative', 'design studio', 'graphic design', 'branding agency', 'advertising agency', 'content studio', 'ux', 'illustration'] },
  { slug: 'security', name: 'Security Services', matchKeywords: ['security', 'guarding', 'guard services', 'alarm', 'cctv', 'surveillance', 'watchman', 'manned guarding'] },
  { slug: 'professional_services', name: 'Professional Services', matchKeywords: ['professional services', 'consultancy', 'consulting', 'audit', 'bookkeeping', 'accounting', 'legal', 'law firm', 'architect'] },
  { slug: 'industrial', name: 'Industrial / Manufacturing', matchKeywords: ['industrial', 'manufactur', 'factory', 'fabrication', 'welding', 'engineering works', 'steel works', 'foundry'] },
  { slug: 'agriculture', name: 'Agriculture & Agri-business', matchKeywords: ['agri', 'farm', 'horticulture', 'dairy', 'poultry', 'irrigation', 'livestock', 'agrovet'] },
]

const commonTerms = 'Pricing covers only the work listed. Any additional work will be quoted for approval before it begins.'

const packs: Record<string, IndustryPack> = {
  handyman: {
    services: [
      { name: 'Call-out and assessment', category: 'Visit & diagnosis', kind: 'SERVICE', description: 'Travel to site and assess the requested work.', unit: 'visit' },
      { name: 'Repair labour', category: 'Labour', kind: 'SERVICE', description: 'Handyman labour on site.', unit: 'hour' },
      { name: 'Installation labour', category: 'Labour', kind: 'SERVICE', description: 'Installation work at the customer site.', unit: 'hour' },
      { name: 'Materials and fittings', category: 'Materials', kind: 'PRODUCT', description: 'Materials required for the approved work.', unit: 'item' },
      { name: 'Removal and disposal', category: 'Finishing & disposal', kind: 'SERVICE', description: 'Removal and disposal of agreed waste.', unit: 'job' },
    ],
    templates: [
      { name: 'Repair visit', description: 'Assess the issue, then price the agreed repair.', workflow: 'VISIT_AND_REPAIR', lineItems: [{ description: 'Call-out and assessment', unit: 'visit' }, { description: 'Repair labour', unit: 'hour' }, { description: 'Materials and fittings', unit: 'item' }], defaultNotes: 'Final materials and work are confirmed after the site assessment.', defaultTerms: commonTerms },
      { name: 'Installation project', description: 'Price installation work, materials, and finishing.', workflow: 'LABOUR_AND_MATERIALS', lineItems: [{ description: 'Installation labour', unit: 'hour' }, { description: 'Materials and fittings', unit: 'item' }, { description: 'Removal and disposal', unit: 'job' }], defaultNotes: 'Confirm measurements and access before work starts.', defaultTerms: commonTerms },
    ],
  },
  plumbing: {
    services: [
      { name: 'Plumbing call-out', category: 'Visit & diagnosis', kind: 'SERVICE', description: 'Attend site and inspect the plumbing issue.', unit: 'visit' },
      { name: 'Leak or blockage repair', category: 'Repairs', kind: 'SERVICE', description: 'Labour to repair a leak or clear a blockage.', unit: 'hour' },
      { name: 'Pipework installation', category: 'Installation', kind: 'SERVICE', description: 'Install or replace pipework.', unit: 'hour' },
      { name: 'Plumbing parts', category: 'Materials', kind: 'PRODUCT', description: 'Pipes, fittings, valves, and other parts.', unit: 'item' },
      { name: 'Water system check', category: 'Inspection', kind: 'SERVICE', description: 'Check the completed work for leaks and operation.', unit: 'job' },
    ],
    templates: [
      { name: 'Plumbing repair visit', description: 'Diagnose and quote a repair with parts.', workflow: 'VISIT_AND_REPAIR', lineItems: [{ description: 'Plumbing call-out', unit: 'visit' }, { description: 'Leak or blockage repair', unit: 'hour' }, { description: 'Plumbing parts', unit: 'item' }], defaultNotes: 'Parts are confirmed after inspection.', defaultTerms: commonTerms },
      { name: 'Pipework installation', description: 'Price labour, pipework, and system checks.', workflow: 'LABOUR_AND_MATERIALS', lineItems: [{ description: 'Pipework installation', unit: 'hour' }, { description: 'Plumbing parts', unit: 'item' }, { description: 'Water system check', unit: 'job' }], defaultNotes: 'Customer access to the work area is required.', defaultTerms: commonTerms },
    ],
  },
  electrical: {
    services: [
      { name: 'Electrical call-out', category: 'Visit & diagnosis', kind: 'SERVICE', description: 'Attend site and assess the electrical request.', unit: 'visit' },
      { name: 'Electrical fault finding', category: 'Inspection', kind: 'SERVICE', description: 'Trace and diagnose an electrical fault.', unit: 'hour' },
      { name: 'Electrical installation labour', category: 'Labour', kind: 'SERVICE', description: 'Installation or repair labour.', unit: 'hour' },
      // Electrical products are filed under their own shelf categories rather than the
      // generic "Materials". Each shelf below is catalogue-only: it exists so an
      // electrical business can file a product under it (catalogueCategoriesForPack
      // reads every starter), but it is not seeded as a starter item into new workspaces.
      { name: 'Cables & wiring', category: 'Cables & Wiring', kind: 'PRODUCT', unit: 'item', description: 'Twin & earth, single core, and flexible cables, in their sizes and lengths.', catalogueOnly: true },
      { name: 'Circuit protection', category: 'Circuit Protection', kind: 'PRODUCT', unit: 'item', description: 'MCBs, MCCBs, RCDs, fuses, and breaker accessories.', catalogueOnly: true },
      { name: 'Switches & sockets', category: 'Switches & Sockets', kind: 'PRODUCT', unit: 'item', description: 'Light switches, sockets, cooker and USB units, and dimmers.', catalogueOnly: true },
      { name: 'Lighting', category: 'Lighting', kind: 'PRODUCT', unit: 'item', description: 'LED bulbs and tubes, fittings, floodlights, and lighting controls.', catalogueOnly: true },
      { name: 'Distribution boards', category: 'Distribution Boards', kind: 'PRODUCT', unit: 'item', description: 'Consumer units, distribution boards, and their accessories.', catalogueOnly: true },
      { name: 'Fans & heating', category: 'Fans & Heating', kind: 'PRODUCT', unit: 'item', description: 'Ceiling, wall, and exhaust fans, water heaters, and heaters.', catalogueOnly: true },
      { name: 'Conduit & trunking', category: 'Conduit & Trunking', kind: 'PRODUCT', unit: 'item', description: 'PVC and flexible conduit, trunking, and their accessories.', catalogueOnly: true },
      { name: 'Extensions & adaptors', category: 'Extensions & Adaptors', kind: 'PRODUCT', unit: 'item', description: 'Extension leads, multi-adaptors, and travel adaptors.', catalogueOnly: true },
      { name: 'Industrial plugs & sockets', category: 'Industrial Plugs & Sockets', kind: 'PRODUCT', unit: 'item', description: 'Industrial plugs, sockets, and connectors.', catalogueOnly: true },
      { name: 'Switchgear', category: 'Switchgear', kind: 'PRODUCT', unit: 'item', description: 'Changeover switches, isolators, and panel switchgear.', catalogueOnly: true },
      { name: 'Motor control', category: 'Motor Control', kind: 'PRODUCT', unit: 'item', description: 'Starters, contactors, overloads, and motor control gear.', catalogueOnly: true },
      { name: 'Electrical materials', category: 'Materials', kind: 'PRODUCT', description: 'Cables, fittings, switches, and parts.', unit: 'item' },
      { name: 'Testing and handover', category: 'Inspection', kind: 'SERVICE', description: 'Test the completed work and hand it over.', unit: 'job' },
    ],
    templates: [
      { name: 'Electrical service visit', description: 'Assess a fault, then price labour and parts.', workflow: 'VISIT_AND_REPAIR', lineItems: [{ description: 'Electrical call-out', unit: 'visit' }, { description: 'Electrical fault finding', unit: 'hour' }, { description: 'Electrical parts and fittings', unit: 'item' }], defaultNotes: 'The scope is confirmed after testing the reported issue.', defaultTerms: commonTerms },
      { name: 'Electrical installation', description: 'Price installation labour, fittings, and testing.', workflow: 'LABOUR_AND_MATERIALS', lineItems: [{ description: 'Electrical installation labour', unit: 'hour' }, { description: 'Electrical parts and fittings', unit: 'item' }, { description: 'Testing and handover', unit: 'job' }], defaultNotes: 'Customer access to the work area is required.', defaultTerms: commonTerms },
    ],
  },
  cleaning: {
    services: [
      { name: 'Standard cleaning', category: 'Cleaning services', kind: 'SERVICE', description: 'Routine cleaning for the agreed rooms or area.', unit: 'visit' },
      { name: 'Deep cleaning', category: 'Cleaning services', kind: 'SERVICE', description: 'Detailed cleaning for the agreed rooms or area.', unit: 'visit' },
      { name: 'Move-in or move-out cleaning', category: 'Cleaning services', kind: 'SERVICE', description: 'Turnover clean for an empty or vacated property.', unit: 'job' },
      { name: 'Window cleaning', category: 'Add-ons', kind: 'SERVICE', description: 'Clean accessible interior or exterior windows.', unit: 'window' },
      { name: 'Cleaning supplies', category: 'Materials', kind: 'PRODUCT', description: 'Consumable supplies for the service.', unit: 'visit' },
    ],
    templates: [
      { name: 'One-time clean', description: 'Set out the service, add-ons, and supplies.', workflow: 'CLEANING_VISIT', lineItems: [{ description: 'Standard cleaning', unit: 'visit' }, { description: 'Window cleaning', unit: 'window' }, { description: 'Cleaning supplies', unit: 'visit' }], defaultNotes: 'Please confirm room count, access, and requested add-ons.', defaultTerms: commonTerms },
      { name: 'Deep clean', description: 'Quote a detailed one-off cleaning visit.', workflow: 'CLEANING_VISIT', lineItems: [{ description: 'Deep cleaning', unit: 'visit' }, { description: 'Cleaning supplies', unit: 'visit' }], defaultNotes: 'The quote assumes the rooms and condition described by the customer.', defaultTerms: commonTerms },
    ],
  },
  construction: {
    services: [
      { name: 'Site visit and measurement', category: 'Planning & visits', kind: 'SERVICE', description: 'Attend site, take measurements, and discuss scope.', unit: 'visit' },
      { name: 'Skilled labour', category: 'Labour', kind: 'SERVICE', description: 'Skilled work for the agreed project scope.', unit: 'day' },
      { name: 'General labour', category: 'Labour', kind: 'SERVICE', description: 'General project labour.', unit: 'day' },
      { name: 'Building materials', category: 'Materials', kind: 'PRODUCT', description: 'Materials specified for the project.', unit: 'item' },
      { name: 'Finishing work', category: 'Finishing', kind: 'SERVICE', description: 'Finishing tasks included in the scope.', unit: 'job' },
    ],
    templates: [
      { name: 'Site assessment', description: 'Start with a visit and a scoped project estimate.', workflow: 'SITE_VISIT', lineItems: [{ description: 'Site visit and measurement', unit: 'visit' }, { description: 'Project estimate preparation', unit: 'job' }], defaultNotes: 'This assessment precedes the detailed project quotation.', defaultTerms: commonTerms },
      { name: 'Labour and materials', description: 'Separate labour, materials, and finishing.', workflow: 'PROJECT_SCOPE', lineItems: [{ description: 'Skilled labour', unit: 'day' }, { description: 'General labour', unit: 'day' }, { description: 'Building materials', unit: 'item' }, { description: 'Finishing work', unit: 'job' }], defaultNotes: 'Project stages and material selections are confirmed before work begins.', defaultTerms: commonTerms },
    ],
  },
  retail: {
    services: [
      { name: 'Product', category: 'Products', kind: 'PRODUCT', description: 'Add your product name, size, or model.', unit: 'item' },
      { name: 'Bulk product order', category: 'Products', kind: 'PRODUCT', description: 'Products supplied in bulk quantities.', unit: 'box' },
      { name: 'Delivery', category: 'Delivery & installation', kind: 'SERVICE', description: 'Deliver products to the customer location.', unit: 'trip' },
      { name: 'Installation', category: 'Delivery & installation', kind: 'SERVICE', description: 'Install the supplied products.', unit: 'hour' },
    ],
    templates: [
      { name: 'Product and delivery', description: 'Quote products, delivery, and installation.', workflow: 'PRODUCT_DELIVERY', lineItems: [{ description: 'Product', unit: 'item' }, { description: 'Delivery', unit: 'trip' }, { description: 'Installation', unit: 'hour' }], defaultNotes: 'Confirm product selection, quantity, and delivery address.', defaultTerms: commonTerms },
    ],
  },
  bookshop: {
    services: [
      // Textbooks - Grade 1
      { name: 'Oxford Primary Science Grade 1', category: 'Textbooks', subcategory: 'Grade 1', kind: 'PRODUCT', description: 'Oxford Primary Science textbook for Grade 1', unit: 'book', publisher: 'Oxford', gradeLevel: 'Grade 1', defaultPrice: 450 },
      { name: 'KLB Primary Mathematics Grade 1', category: 'Textbooks', subcategory: 'Grade 1', kind: 'PRODUCT', description: 'KLB Primary Mathematics textbook for Grade 1', unit: 'book', publisher: 'KLB', gradeLevel: 'Grade 1', defaultPrice: 380 },
      { name: 'KLB Primary English Grade 1', category: 'Textbooks', subcategory: 'Grade 1', kind: 'PRODUCT', description: 'KLB Primary English textbook for Grade 1', unit: 'book', publisher: 'KLB', gradeLevel: 'Grade 1', defaultPrice: 350 },
      { name: 'Longhorn Kiswahili Darasa la 1', category: 'Textbooks', subcategory: 'Grade 1', kind: 'PRODUCT', description: 'Longhorn Kiswahili textbook for Grade 1', unit: 'book', publisher: 'Longhorn', gradeLevel: 'Grade 1', defaultPrice: 320 },
      
      // Textbooks - Grade 2
      { name: 'Oxford Primary Science Grade 2', category: 'Textbooks', subcategory: 'Grade 2', kind: 'PRODUCT', description: 'Oxford Primary Science textbook for Grade 2', unit: 'book', publisher: 'Oxford', gradeLevel: 'Grade 2', defaultPrice: 450 },
      { name: 'KLB Primary Mathematics Grade 2', category: 'Textbooks', subcategory: 'Grade 2', kind: 'PRODUCT', description: 'KLB Primary Mathematics textbook for Grade 2', unit: 'book', publisher: 'KLB', gradeLevel: 'Grade 2', defaultPrice: 380 },
      { name: 'KLB Primary English Grade 2', category: 'Textbooks', subcategory: 'Grade 2', kind: 'PRODUCT', description: 'KLB Primary English textbook for Grade 2', unit: 'book', publisher: 'KLB', gradeLevel: 'Grade 2', defaultPrice: 350 },
      { name: 'Spotlight Social Studies Grade 2', category: 'Textbooks', subcategory: 'Grade 2', kind: 'PRODUCT', description: 'Spotlight Social Studies textbook for Grade 2', unit: 'book', publisher: 'Spotlight', gradeLevel: 'Grade 2', defaultPrice: 400 },
      
      // Textbooks - Grade 3
      { name: 'Oxford Primary Science Grade 3', category: 'Textbooks', subcategory: 'Grade 3', kind: 'PRODUCT', description: 'Oxford Primary Science textbook for Grade 3', unit: 'book', publisher: 'Oxford', gradeLevel: 'Grade 3', defaultPrice: 480 },
      { name: 'KLB Primary Mathematics Grade 3', category: 'Textbooks', subcategory: 'Grade 3', kind: 'PRODUCT', description: 'KLB Primary Mathematics textbook for Grade 3', unit: 'book', publisher: 'KLB', gradeLevel: 'Grade 3', defaultPrice: 400 },
      { name: 'KLB Primary English Grade 3', category: 'Textbooks', subcategory: 'Grade 3', kind: 'PRODUCT', description: 'KLB Primary English textbook for Grade 3', unit: 'book', publisher: 'KLB', gradeLevel: 'Grade 3', defaultPrice: 370 },
      { name: 'Longhorn Kiswahili Darasa la 3', category: 'Textbooks', subcategory: 'Grade 3', kind: 'PRODUCT', description: 'Longhorn Kiswahili textbook for Grade 3', unit: 'book', publisher: 'Longhorn', gradeLevel: 'Grade 3', defaultPrice: 350 },
      { name: 'KLB Primary CRE Grade 3', category: 'Textbooks', subcategory: 'Grade 3', kind: 'PRODUCT', description: 'KLB Christian Religious Education for Grade 3', unit: 'book', publisher: 'KLB', gradeLevel: 'Grade 3', defaultPrice: 320 },
      
      // Textbooks - Grade 4
      { name: 'Oxford Primary Science Grade 4', category: 'Textbooks', subcategory: 'Grade 4', kind: 'PRODUCT', description: 'Oxford Primary Science textbook for Grade 4', unit: 'book', publisher: 'Oxford', gradeLevel: 'Grade 4', defaultPrice: 500 },
      { name: 'KLB Primary Mathematics Grade 4', category: 'Textbooks', subcategory: 'Grade 4', kind: 'PRODUCT', description: 'KLB Primary Mathematics textbook for Grade 4', unit: 'book', publisher: 'KLB', gradeLevel: 'Grade 4', defaultPrice: 420 },
      { name: 'KLB Primary English Grade 4', category: 'Textbooks', subcategory: 'Grade 4', kind: 'PRODUCT', description: 'KLB Primary English textbook for Grade 4', unit: 'book', publisher: 'KLB', gradeLevel: 'Grade 4', defaultPrice: 390 },
      { name: 'Spotlight Social Studies Grade 4', category: 'Textbooks', subcategory: 'Grade 4', kind: 'PRODUCT', description: 'Spotlight Social Studies textbook for Grade 4', unit: 'book', publisher: 'Spotlight', gradeLevel: 'Grade 4', defaultPrice: 420 },
      
      // Textbooks - Grade 5
      { name: 'Oxford Primary Science Grade 5', category: 'Textbooks', subcategory: 'Grade 5', kind: 'PRODUCT', description: 'Oxford Primary Science textbook for Grade 5', unit: 'book', publisher: 'Oxford', gradeLevel: 'Grade 5', defaultPrice: 520 },
      { name: 'KLB Primary Mathematics Grade 5', category: 'Textbooks', subcategory: 'Grade 5', kind: 'PRODUCT', description: 'KLB Primary Mathematics textbook for Grade 5', unit: 'book', publisher: 'KLB', gradeLevel: 'Grade 5', defaultPrice: 440 },
      { name: 'KLB Primary English Grade 5', category: 'Textbooks', subcategory: 'Grade 5', kind: 'PRODUCT', description: 'KLB Primary English textbook for Grade 5', unit: 'book', publisher: 'KLB', gradeLevel: 'Grade 5', defaultPrice: 410 },
      { name: 'Longhorn Kiswahili Darasa la 5', category: 'Textbooks', subcategory: 'Grade 5', kind: 'PRODUCT', description: 'Longhorn Kiswahili textbook for Grade 5', unit: 'book', publisher: 'Longhorn', gradeLevel: 'Grade 5', defaultPrice: 380 },
      
      // Textbooks - Grade 6
      { name: 'Oxford Primary Science Grade 6', category: 'Textbooks', subcategory: 'Grade 6', kind: 'PRODUCT', description: 'Oxford Primary Science textbook for Grade 6', unit: 'book', publisher: 'Oxford', gradeLevel: 'Grade 6', defaultPrice: 540 },
      { name: 'KLB Primary Mathematics Grade 6', category: 'Textbooks', subcategory: 'Grade 6', kind: 'PRODUCT', description: 'KLB Primary Mathematics textbook for Grade 6', unit: 'book', publisher: 'KLB', gradeLevel: 'Grade 6', defaultPrice: 460 },
      { name: 'KLB Primary English Grade 6', category: 'Textbooks', subcategory: 'Grade 6', kind: 'PRODUCT', description: 'KLB Primary English textbook for Grade 6', unit: 'book', publisher: 'KLB', gradeLevel: 'Grade 6', defaultPrice: 430 },
      { name: 'KLB Primary CRE Grade 6', category: 'Textbooks', subcategory: 'Grade 6', kind: 'PRODUCT', description: 'KLB Christian Religious Education for Grade 6', unit: 'book', publisher: 'KLB', gradeLevel: 'Grade 6', defaultPrice: 350 },
      
      // Textbooks - Grade 7
      { name: 'Oxford Science Junior Secondary Grade 7', category: 'Textbooks', subcategory: 'Grade 7', kind: 'PRODUCT', description: 'Oxford Science textbook for Grade 7', unit: 'book', publisher: 'Oxford', gradeLevel: 'Grade 7', defaultPrice: 580 },
      { name: 'KLB Mathematics Grade 7', category: 'Textbooks', subcategory: 'Grade 7', kind: 'PRODUCT', description: 'KLB Mathematics textbook for Grade 7', unit: 'book', publisher: 'KLB', gradeLevel: 'Grade 7', defaultPrice: 500 },
      { name: 'KLB English Grade 7', category: 'Textbooks', subcategory: 'Grade 7', kind: 'PRODUCT', description: 'KLB English textbook for Grade 7', unit: 'book', publisher: 'KLB', gradeLevel: 'Grade 7', defaultPrice: 460 },
      { name: 'Spotlight Social Studies Grade 7', category: 'Textbooks', subcategory: 'Grade 7', kind: 'PRODUCT', description: 'Spotlight Social Studies textbook for Grade 7', unit: 'book', publisher: 'Spotlight', gradeLevel: 'Grade 7', defaultPrice: 480 },
      { name: 'Longhorn Kiswahili Darasa la 7', category: 'Textbooks', subcategory: 'Grade 7', kind: 'PRODUCT', description: 'Longhorn Kiswahili textbook for Grade 7', unit: 'book', publisher: 'Longhorn', gradeLevel: 'Grade 7', defaultPrice: 420 },
      
      // Textbooks - Grade 8
      { name: 'Oxford Science Junior Secondary Grade 8', category: 'Textbooks', subcategory: 'Grade 8', kind: 'PRODUCT', description: 'Oxford Science textbook for Grade 8', unit: 'book', publisher: 'Oxford', gradeLevel: 'Grade 8', defaultPrice: 600 },
      { name: 'KLB Mathematics Grade 8', category: 'Textbooks', subcategory: 'Grade 8', kind: 'PRODUCT', description: 'KLB Mathematics textbook for Grade 8', unit: 'book', publisher: 'KLB', gradeLevel: 'Grade 8', defaultPrice: 520 },
      { name: 'KLB English Grade 8', category: 'Textbooks', subcategory: 'Grade 8', kind: 'PRODUCT', description: 'KLB English textbook for Grade 8', unit: 'book', publisher: 'KLB', gradeLevel: 'Grade 8', defaultPrice: 480 },
      { name: 'KLB CRE Grade 8', category: 'Textbooks', subcategory: 'Grade 8', kind: 'PRODUCT', description: 'KLB Christian Religious Education for Grade 8', unit: 'book', publisher: 'KLB', gradeLevel: 'Grade 8', defaultPrice: 370 },
      
      // Stationery
      { name: 'Mathematical set', category: 'Stationery', kind: 'PRODUCT', description: 'Complete mathematical instrument set', unit: 'set', defaultPrice: 180 },
      { name: '30cm wooden ruler', category: 'Stationery', kind: 'PRODUCT', description: '30cm wooden ruler for school use', unit: 'piece', defaultPrice: 25 },
      { name: 'HB pencils pack of 10', category: 'Stationery', kind: 'PRODUCT', description: 'Pack of 10 HB pencils', unit: 'pack', defaultPrice: 85 },
      { name: 'Blue biro pens pack of 5', category: 'Stationery', kind: 'PRODUCT', description: 'Pack of 5 blue ballpoint pens', unit: 'pack', defaultPrice: 60 },
      { name: 'A4 exercise book 100 pages', category: 'Stationery', kind: 'PRODUCT', description: 'A4 exercise book with 100 pages', unit: 'book', defaultPrice: 55 },
      { name: 'A5 exercise book 60 pages', category: 'Stationery', kind: 'PRODUCT', description: 'A5 exercise book with 60 pages', unit: 'book', defaultPrice: 35 },
      { name: 'Graph book A4', category: 'Stationery', kind: 'PRODUCT', description: 'A4 graph book for mathematics', unit: 'book', defaultPrice: 65 },
      { name: 'Drawing book A4', category: 'Stationery', kind: 'PRODUCT', description: 'A4 drawing book for art', unit: 'book', defaultPrice: 55 },
      { name: 'Crayons box of 24', category: 'Stationery', kind: 'PRODUCT', description: 'Box of 24 coloured crayons', unit: 'box', defaultPrice: 120 },
      { name: 'Colour pencils box of 12', category: 'Stationery', kind: 'PRODUCT', description: 'Box of 12 coloured pencils', unit: 'box', defaultPrice: 95 },
      { name: 'Scissors (school)', category: 'Stationery', kind: 'PRODUCT', description: 'School scissors for safe use', unit: 'piece', defaultPrice: 65 },
      { name: 'Glue stick', category: 'Stationery', kind: 'PRODUCT', description: 'Glue stick for school projects', unit: 'piece', defaultPrice: 45 },
      { name: 'Protractor', category: 'Stationery', kind: 'PRODUCT', description: 'Protractor for geometry', unit: 'piece', defaultPrice: 40 },
      { name: 'Compass set', category: 'Stationery', kind: 'PRODUCT', description: 'Compass set for geometry', unit: 'set', defaultPrice: 90 },
      { name: 'Eraser 2-pack', category: 'Stationery', kind: 'PRODUCT', description: 'Pack of 2 erasers', unit: 'pack', defaultPrice: 20 },
      { name: 'Pencil sharpener', category: 'Stationery', kind: 'PRODUCT', description: 'Pencil sharpener', unit: 'piece', defaultPrice: 20 },
      
      // School Supplies
      { name: 'School backpack', category: 'School Supplies', kind: 'PRODUCT', description: 'Durable school backpack', unit: 'piece', defaultPrice: 1200 },
      { name: 'Clear book file folder A4', category: 'School Supplies', kind: 'PRODUCT', description: 'A4 clear book file folder', unit: 'piece', defaultPrice: 95 },
      { name: 'Scientific calculator Casio FX-82ES', category: 'School Supplies', kind: 'PRODUCT', description: 'Casio FX-82ES scientific calculator', unit: 'piece', defaultPrice: 1850 },
      { name: 'Geometry set', category: 'School Supplies', kind: 'PRODUCT', description: 'Complete geometry set', unit: 'set', defaultPrice: 220 },
      { name: 'Plastic ruler set 30cm + 15cm', category: 'School Supplies', kind: 'PRODUCT', description: 'Set of plastic rulers 30cm and 15cm', unit: 'set', defaultPrice: 45 },
      
      // Reference Books
      { name: 'Oxford English Dictionary Primary', category: 'Reference Books', kind: 'PRODUCT', description: 'Oxford English Dictionary for primary schools', unit: 'book', publisher: 'Oxford', defaultPrice: 650 },
      { name: 'Kiswahili-English Dictionary', category: 'Reference Books', kind: 'PRODUCT', description: 'Kiswahili to English dictionary', unit: 'book', publisher: 'KLB', defaultPrice: 580 },
      { name: 'Kenya Primary Atlas', category: 'Reference Books', kind: 'PRODUCT', description: 'Atlas for primary schools in Kenya', unit: 'book', publisher: 'Oxford', defaultPrice: 720 },
      { name: 'Concise Thesaurus', category: 'Reference Books', kind: 'PRODUCT', description: 'Concise thesaurus for students', unit: 'book', publisher: 'Oxford', defaultPrice: 500 },
      
      // Supplementary Reading
      { name: 'Storybook collection Grade 1-3', category: 'Supplementary Reading', kind: 'PRODUCT', description: 'Collection of storybooks for Grades 1-3', unit: 'set', defaultPrice: 280 },
      { name: 'Holiday activity book', category: 'Supplementary Reading', kind: 'PRODUCT', description: 'Holiday activity book for primary students', unit: 'book', defaultPrice: 150 },
      { name: 'Reading comprehension workbook', category: 'Supplementary Reading', kind: 'PRODUCT', description: 'Reading comprehension workbook', unit: 'book', defaultPrice: 220 },
    ],
    templates: [
      { name: 'Textbook order', description: 'Quote textbooks and school supplies for a student.', workflow: 'PRODUCT_DELIVERY', lineItems: [{ description: 'Textbook', unit: 'book' }, { description: 'Exercise book', unit: 'book' }, { description: 'Stationery items', unit: 'item' }], defaultNotes: 'Confirm grade level and subject requirements.', defaultTerms: commonTerms },
      { name: 'School supplies package', description: 'Complete school supplies package for a student.', workflow: 'PRODUCT_DELIVERY', lineItems: [{ description: 'School supplies', unit: 'item' }], defaultNotes: 'Package tailored to student grade level.', defaultTerms: commonTerms },
    ],
  },
  hardware: {
    services: [
      { name: 'Cement 50kg bag', category: 'Building Materials', kind: 'PRODUCT', description: 'Cement in 50kg bags', unit: 'bag', defaultPrice: 750 },
      { name: 'Iron sheets 3m gauge 28', category: 'Roofing Materials', kind: 'PRODUCT', description: 'Iron roofing sheets 3 metres gauge 28', unit: 'piece', defaultPrice: 850 },
      { name: 'Steel reinforcement bars 12mm', category: 'Building Materials', kind: 'PRODUCT', description: 'Steel reinforcement bars 12mm diameter', unit: 'piece', defaultPrice: 1200 },
      { name: 'PVC pipe 4-inch', category: 'Plumbing Fittings', kind: 'PRODUCT', description: 'PVC pipe 4-inch diameter', unit: 'metre', defaultPrice: 450 },
      { name: 'Electrical cable 2.5mm twin', category: 'Electrical Fittings', kind: 'PRODUCT', description: 'Twin electrical cable 2.5mm', unit: 'metre', defaultPrice: 85 },
      { name: 'Paint 20L emulsion white', category: 'Paint & Finishing', kind: 'PRODUCT', description: 'Emulsion paint 20 litre white', unit: 'bucket', defaultPrice: 2800 },
      { name: 'Door lock set', category: 'Hardware & Tools', kind: 'PRODUCT', description: 'Standard door lock set', unit: 'set', defaultPrice: 950 },
      { name: 'Hinges heavy duty pair', category: 'Hardware & Tools', kind: 'PRODUCT', description: 'Heavy duty door hinges, pair', unit: 'pair', defaultPrice: 320 },
      { name: 'Nails 4-inch box', category: 'Hardware & Tools', kind: 'PRODUCT', description: 'Box of 4-inch nails', unit: 'box', defaultPrice: 450 },
      { name: 'Timber 4x2 treated', category: 'Building Materials', kind: 'PRODUCT', description: 'Treated timber 4x2 inches', unit: 'piece', defaultPrice: 580 },
      { name: 'Screws assorted pack', category: 'Hardware & Tools', kind: 'PRODUCT', description: 'Assorted screws pack', unit: 'pack', defaultPrice: 180 },
      { name: 'Spade/jembe', category: 'Hardware & Tools', kind: 'PRODUCT', description: 'Garden spade or jembe', unit: 'piece', defaultPrice: 650 },
      { name: 'Wheelbarrow standard', category: 'Hardware & Tools', kind: 'PRODUCT', description: 'Standard wheelbarrow', unit: 'piece', defaultPrice: 4500 },
      { name: 'Padlock heavy duty', category: 'Hardware & Tools', kind: 'PRODUCT', description: 'Heavy duty padlock', unit: 'piece', defaultPrice: 420 },
    ],
    templates: [
      { name: 'Hardware supplies', description: 'Quote building materials and hardware.', workflow: 'PRODUCT_DELIVERY', lineItems: [{ description: 'Building materials', unit: 'item' }, { description: 'Hardware items', unit: 'item' }], defaultNotes: 'Confirm quantities and delivery location.', defaultTerms: commonTerms },
    ],
  },
  pharmacy: {
    services: [
      { name: 'Paracetamol 500mg tablets', category: 'OTC Medicines', kind: 'PRODUCT', description: 'Paracetamol 500mg pain relief tablets', unit: 'pack', defaultPrice: 50 },
      { name: 'Ibuprofen 400mg tablets', category: 'OTC Medicines', kind: 'PRODUCT', description: 'Ibuprofen 400mg anti-inflammatory tablets', unit: 'pack', defaultPrice: 80 },
      { name: 'Cough syrup 100ml', category: 'OTC Medicines', kind: 'PRODUCT', description: 'Cough syrup 100ml bottle', unit: 'bottle', defaultPrice: 180 },
      { name: 'Antibiotic ointment', category: 'First Aid', kind: 'PRODUCT', description: 'Topical antibiotic ointment', unit: 'tube', defaultPrice: 120 },
      { name: 'Bandages assorted pack', category: 'First Aid', kind: 'PRODUCT', description: 'Assorted bandages pack', unit: 'pack', defaultPrice: 150 },
      { name: 'Digital thermometer', category: 'Health Products', kind: 'PRODUCT', description: 'Digital clinical thermometer', unit: 'piece', defaultPrice: 450 },
      { name: 'Blood pressure monitor', category: 'Health Products', kind: 'PRODUCT', description: 'Digital blood pressure monitor', unit: 'piece', defaultPrice: 2800 },
      { name: 'Multivitamins bottle', category: 'Health Products', kind: 'PRODUCT', description: 'Multivitamin supplement bottle', unit: 'bottle', defaultPrice: 650 },
      { name: 'Hand sanitizer 500ml', category: 'Personal Care', kind: 'PRODUCT', description: 'Hand sanitizer 500ml bottle', unit: 'bottle', defaultPrice: 280 },
      { name: 'Face masks box of 50', category: 'Personal Care', kind: 'PRODUCT', description: 'Disposable face masks box of 50', unit: 'box', defaultPrice: 450 },
      { name: 'Antiseptic liquid 500ml', category: 'First Aid', kind: 'PRODUCT', description: 'Antiseptic liquid 500ml', unit: 'bottle', defaultPrice: 320 },
      { name: 'Pain relief gel', category: 'OTC Medicines', kind: 'PRODUCT', description: 'Topical pain relief gel', unit: 'tube', defaultPrice: 380 },
    ],
    templates: [
      { name: 'Health supplies order', description: 'Quote medicines and health products.', workflow: 'PRODUCT_DELIVERY', lineItems: [{ description: 'Medicine', unit: 'item' }, { description: 'Health product', unit: 'item' }], defaultNotes: 'Confirm product availability and prescription requirements.', defaultTerms: commonTerms },
    ],
  },
  restaurant: {
    services: [
      { name: 'Breakfast special', category: 'Food & Beverages', kind: 'PRODUCT', description: 'Full breakfast meal', unit: 'plate', defaultPrice: 350 },
      { name: 'Lunch meal', category: 'Food & Beverages', kind: 'PRODUCT', description: 'Standard lunch meal', unit: 'plate', defaultPrice: 450 },
      { name: 'Dinner meal', category: 'Food & Beverages', kind: 'PRODUCT', description: 'Dinner meal', unit: 'plate', defaultPrice: 550 },
      { name: 'Soft drinks', category: 'Food & Beverages', kind: 'PRODUCT', description: 'Assorted soft drinks', unit: 'bottle', defaultPrice: 100 },
      { name: 'Fresh juice', category: 'Food & Beverages', kind: 'PRODUCT', description: 'Fresh fruit juice', unit: 'glass', defaultPrice: 150 },
      { name: 'Catering buffet per person', category: 'Catering Packages', kind: 'SERVICE', description: 'Buffet catering per person', unit: 'person', defaultPrice: 850 },
      { name: 'Event catering setup', category: 'Catering Packages', kind: 'SERVICE', description: 'Event catering setup and service', unit: 'event', defaultPrice: 5000 },
      { name: 'Packed lunch box', category: 'Catering Packages', kind: 'PRODUCT', description: 'Individual packed lunch box', unit: 'box', defaultPrice: 380 },
      { name: 'Birthday cake', category: 'Bakery', kind: 'PRODUCT', description: 'Custom birthday cake', unit: 'cake', defaultPrice: 2500 },
      { name: 'Pastries assorted', category: 'Bakery', kind: 'PRODUCT', description: 'Assorted pastries', unit: 'piece', defaultPrice: 120 },
      { name: 'Coffee/tea service', category: 'Food & Beverages', kind: 'SERVICE', description: 'Coffee or tea service per person', unit: 'person', defaultPrice: 80 },
    ],
    templates: [
      { name: 'Event catering', description: 'Quote catering services for an event.', workflow: 'CATERING_EVENT', lineItems: [{ description: 'Catering buffet per person', unit: 'person' }, { description: 'Event catering setup', unit: 'event' }], defaultNotes: 'Confirm guest count and menu preferences.', defaultTerms: commonTerms },
      { name: 'Daily meal order', description: 'Quote regular meal orders.', workflow: 'PRODUCT_DELIVERY', lineItems: [{ description: 'Meal', unit: 'plate' }, { description: 'Beverages', unit: 'bottle' }], defaultNotes: 'Confirm delivery time and location.', defaultTerms: commonTerms },
    ],
  },
  auto_repair: {
    services: [
      { name: 'Vehicle inspection', category: 'Diagnostics', kind: 'SERVICE', description: 'Comprehensive vehicle inspection', unit: 'job', defaultPrice: 1500 },
      { name: 'Engine diagnostics', category: 'Diagnostics', kind: 'SERVICE', description: 'Engine diagnostic scan and report', unit: 'job', defaultPrice: 2000 },
      { name: 'Oil change', category: 'Labour', kind: 'SERVICE', description: 'Engine oil and filter change', unit: 'job', defaultPrice: 1200 },
      { name: 'Brake service', category: 'Labour', kind: 'SERVICE', description: 'Brake system service and inspection', unit: 'job', defaultPrice: 2500 },
      { name: 'Tyre replacement', category: 'Labour', kind: 'SERVICE', description: 'Tyre removal and replacement', unit: 'tyre', defaultPrice: 500 },
      { name: 'Battery replacement', category: 'Labour', kind: 'SERVICE', description: 'Car battery replacement', unit: 'job', defaultPrice: 800 },
      { name: 'Mechanic labour hourly', category: 'Labour', kind: 'SERVICE', description: 'Mechanic labour per hour', unit: 'hour', defaultPrice: 1500 },
      { name: 'Engine oil 5L', category: 'Spare Parts', kind: 'PRODUCT', description: 'Engine oil 5 litre container', unit: 'bottle', defaultPrice: 2800 },
      { name: 'Oil filter', category: 'Spare Parts', kind: 'PRODUCT', description: 'Engine oil filter', unit: 'piece', defaultPrice: 650 },
      { name: 'Brake pads set', category: 'Spare Parts', kind: 'PRODUCT', description: 'Brake pads set', unit: 'set', defaultPrice: 3500 },
      { name: 'Car battery', category: 'Spare Parts', kind: 'PRODUCT', description: 'Car battery', unit: 'piece', defaultPrice: 8500 },
      { name: 'Coolant 1L', category: 'Consumables', kind: 'PRODUCT', description: 'Engine coolant 1 litre', unit: 'bottle', defaultPrice: 450 },
    ],
    templates: [
      { name: 'Vehicle service', description: 'Quote vehicle service with parts and labour.', workflow: 'LABOUR_AND_MATERIALS', lineItems: [{ description: 'Inspection', unit: 'job' }, { description: 'Labour', unit: 'hour' }, { description: 'Parts', unit: 'item' }], defaultNotes: 'Parts availability confirmed after inspection.', defaultTerms: commonTerms },
    ],
  },
  salon: {
    services: [
      { name: 'Haircut - mens', category: 'Hair Services', kind: 'SERVICE', description: 'Mens haircut and styling', unit: 'job', defaultPrice: 300 },
      { name: 'Haircut - ladies', category: 'Hair Services', kind: 'SERVICE', description: 'Ladies haircut and styling', unit: 'job', defaultPrice: 500 },
      { name: 'Hair braiding', category: 'Hair Services', kind: 'SERVICE', description: 'Hair braiding service', unit: 'job', defaultPrice: 1200 },
      { name: 'Hair weaving', category: 'Hair Services', kind: 'SERVICE', description: 'Hair weaving service', unit: 'job', defaultPrice: 2500 },
      { name: 'Hair colouring', category: 'Hair Services', kind: 'SERVICE', description: 'Hair colouring service', unit: 'job', defaultPrice: 2000 },
      { name: 'Manicure', category: 'Beauty Services', kind: 'SERVICE', description: 'Manicure service', unit: 'job', defaultPrice: 500 },
      { name: 'Pedicure', category: 'Beauty Services', kind: 'SERVICE', description: 'Pedicure service', unit: 'job', defaultPrice: 650 },
      { name: 'Facial treatment', category: 'Beauty Services', kind: 'SERVICE', description: 'Facial treatment', unit: 'job', defaultPrice: 1500 },
      { name: 'Makeup service', category: 'Beauty Services', kind: 'SERVICE', description: 'Professional makeup service', unit: 'job', defaultPrice: 2500 },
      { name: 'Hair relaxer', category: 'Products', kind: 'PRODUCT', description: 'Hair relaxer product', unit: 'bottle', defaultPrice: 850 },
      { name: 'Shampoo', category: 'Products', kind: 'PRODUCT', description: 'Professional shampoo', unit: 'bottle', defaultPrice: 650 },
    ],
    templates: [
      { name: 'Salon service', description: 'Quote salon services and products.', workflow: 'SERVICE_ENGAGEMENT', lineItems: [{ description: 'Service', unit: 'job' }, { description: 'Products', unit: 'item' }], defaultNotes: 'Confirm service requirements and timing.', defaultTerms: commonTerms },
    ],
  },
  tailoring: {
    services: [
      { name: 'Suit tailoring', category: 'Sewing Services', kind: 'SERVICE', description: 'Custom suit tailoring', unit: 'suit', defaultPrice: 5500 },
      { name: 'Dress making', category: 'Sewing Services', kind: 'SERVICE', description: 'Custom dress making', unit: 'dress', defaultPrice: 3500 },
      { name: 'Shirt tailoring', category: 'Sewing Services', kind: 'SERVICE', description: 'Custom shirt tailoring', unit: 'shirt', defaultPrice: 1800 },
      { name: 'Trouser hemming', category: 'Alterations', kind: 'SERVICE', description: 'Trouser hemming service', unit: 'piece', defaultPrice: 250 },
      { name: 'Garment repair', category: 'Alterations', kind: 'SERVICE', description: 'General garment repair', unit: 'job', defaultPrice: 400 },
      { name: 'Zipper replacement', category: 'Alterations', kind: 'SERVICE', description: 'Zipper replacement service', unit: 'job', defaultPrice: 300 },
      { name: 'Cotton fabric per metre', category: 'Fabrics', kind: 'PRODUCT', description: 'Cotton fabric', unit: 'metre', defaultPrice: 450 },
      { name: 'Suiting fabric per metre', category: 'Fabrics', kind: 'PRODUCT', description: 'Suiting fabric', unit: 'metre', defaultPrice: 1200 },
      { name: 'Lining fabric per metre', category: 'Fabrics', kind: 'PRODUCT', description: 'Lining fabric', unit: 'metre', defaultPrice: 280 },
      { name: 'Buttons set', category: 'Accessories', kind: 'PRODUCT', description: 'Buttons set for garment', unit: 'set', defaultPrice: 120 },
    ],
    templates: [
      { name: 'Custom tailoring', description: 'Quote custom tailoring with fabric.', workflow: 'LABOUR_AND_MATERIALS', lineItems: [{ description: 'Tailoring service', unit: 'piece' }, { description: 'Fabric', unit: 'metre' }, { description: 'Accessories', unit: 'item' }], defaultNotes: 'Measurements and fabric selection confirmed before work begins.', defaultTerms: commonTerms },
    ],
  },
  printing: {
    services: [
      { name: 'Business cards 100 copies', category: 'Print Jobs', kind: 'PRODUCT', description: 'Business cards 100 copies', unit: 'set', defaultPrice: 850 },
      { name: 'Flyers A5 500 copies', category: 'Print Jobs', kind: 'PRODUCT', description: 'A5 flyers 500 copies', unit: 'set', defaultPrice: 2500 },
      { name: 'Posters A3 colour', category: 'Print Jobs', kind: 'PRODUCT', description: 'A3 colour posters', unit: 'piece', defaultPrice: 180 },
      { name: 'Brochures A4 tri-fold', category: 'Print Jobs', kind: 'PRODUCT', description: 'A4 tri-fold brochures', unit: 'piece', defaultPrice: 85 },
      { name: 'Banner printing per sqm', category: 'Print Jobs', kind: 'PRODUCT', description: 'Banner printing per square metre', unit: 'sqm', defaultPrice: 650 },
      { name: 'Logo design', category: 'Design Services', kind: 'SERVICE', description: 'Professional logo design', unit: 'job', defaultPrice: 5000 },
      { name: 'Brochure design', category: 'Design Services', kind: 'SERVICE', description: 'Brochure design service', unit: 'job', defaultPrice: 3500 },
      { name: 'Lamination A4', category: 'Finishing', kind: 'SERVICE', description: 'A4 lamination', unit: 'page', defaultPrice: 50 },
      { name: 'Binding spiral', category: 'Finishing', kind: 'SERVICE', description: 'Spiral binding service', unit: 'book', defaultPrice: 150 },
      { name: 'Photocopying black & white', category: 'Print Jobs', kind: 'SERVICE', description: 'Black and white photocopying', unit: 'page', defaultPrice: 5 },
    ],
    templates: [
      { name: 'Print order', description: 'Quote printing and finishing services.', workflow: 'PRODUCT_DELIVERY', lineItems: [{ description: 'Print job', unit: 'set' }, { description: 'Finishing', unit: 'job' }], defaultNotes: 'Confirm artwork files and quantities.', defaultTerms: commonTerms },
    ],
  },
  events: {
    services: [
      { name: 'Venue rental', category: 'Venue', kind: 'SERVICE', description: 'Event venue rental', unit: 'day', defaultPrice: 25000 },
      { name: 'Catering per person', category: 'Catering', kind: 'SERVICE', description: 'Event catering per person', unit: 'person', defaultPrice: 1200 },
      { name: 'Event decor', category: 'Decor', kind: 'SERVICE', description: 'Event decoration service', unit: 'event', defaultPrice: 15000 },
      { name: 'Photography service', category: 'Entertainment', kind: 'SERVICE', description: 'Event photography service', unit: 'event', defaultPrice: 12000 },
      { name: 'DJ service', category: 'Entertainment', kind: 'SERVICE', description: 'DJ and sound system', unit: 'event', defaultPrice: 10000 },
      { name: 'Master of ceremony', category: 'Entertainment', kind: 'SERVICE', description: 'MC service', unit: 'event', defaultPrice: 8000 },
      { name: 'Event coordination', category: 'Coordination', kind: 'SERVICE', description: 'Full event coordination service', unit: 'event', defaultPrice: 20000 },
      { name: 'Tent rental large', category: 'Equipment', kind: 'SERVICE', description: 'Large tent rental', unit: 'piece', defaultPrice: 8000 },
      { name: 'Chairs rental per 100', category: 'Equipment', kind: 'SERVICE', description: 'Chair rental per 100 pieces', unit: 'set', defaultPrice: 3500 },
      { name: 'Tables rental per 10', category: 'Equipment', kind: 'SERVICE', description: 'Table rental per 10 pieces', unit: 'set', defaultPrice: 2500 },
    ],
    templates: [
      { name: 'Event package', description: 'Quote comprehensive event services.', workflow: 'PROJECT_SCOPE', lineItems: [{ description: 'Venue rental', unit: 'day' }, { description: 'Catering per person', unit: 'person' }, { description: 'Decor', unit: 'event' }, { description: 'Entertainment', unit: 'event' }], defaultNotes: 'Confirm guest count, date, and service requirements.', defaultTerms: commonTerms },
    ],
  },
  photography: {
    services: [
      { name: 'Portrait session', category: 'Sessions', kind: 'SERVICE', description: 'Studio portrait session', unit: 'session', defaultPrice: 5000 },
      { name: 'Wedding photography', category: 'Packages', kind: 'SERVICE', description: 'Full day wedding photography', unit: 'event', defaultPrice: 35000 },
      { name: 'Event photography', category: 'Packages', kind: 'SERVICE', description: 'Event photography service', unit: 'event', defaultPrice: 15000 },
      { name: 'Product photography', category: 'Sessions', kind: 'SERVICE', description: 'Product photography per item', unit: 'item', defaultPrice: 800 },
      { name: 'Photo editing per image', category: 'Services', kind: 'SERVICE', description: 'Professional photo editing', unit: 'image', defaultPrice: 300 },
      { name: 'Printed photo 8x10', category: 'Products', kind: 'PRODUCT', description: 'Printed photo 8x10 inches', unit: 'piece', defaultPrice: 450 },
      { name: 'Photo album 20 pages', category: 'Products', kind: 'PRODUCT', description: 'Professional photo album 20 pages', unit: 'album', defaultPrice: 4500 },
      { name: 'Digital photos USB', category: 'Products', kind: 'PRODUCT', description: 'Digital photos on USB drive', unit: 'set', defaultPrice: 1500 },
      { name: 'Canvas print large', category: 'Products', kind: 'PRODUCT', description: 'Large canvas print', unit: 'piece', defaultPrice: 3500 },
      { name: 'Passport photos 4 copies', category: 'Services', kind: 'SERVICE', description: 'Passport photos 4 copies', unit: 'set', defaultPrice: 250 },
    ],
    templates: [
      { name: 'Photography package', description: 'Quote photography session and products.', workflow: 'SERVICE_ENGAGEMENT', lineItems: [{ description: 'Photography session', unit: 'session' }, { description: 'Photo editing', unit: 'image' }, { description: 'Products', unit: 'item' }], defaultNotes: 'Confirm session date, location, and deliverables.', defaultTerms: commonTerms },
    ],
  },
  // ---- Buyer-side institutions ----
  // These organisations buy through requisitions and budgets rather than selling
  // services, so the starter items describe common procurement categories instead
  // of priced deliverables. Prices start at zero until the institution sets them.
  government: {
    services: [
      { name: 'Stationery and office consumables', category: 'Office supplies', kind: 'PRODUCT', description: 'Paper, toner, pens and similar consumables.', unit: 'lot' },
      { name: 'ICT equipment', category: 'ICT & equipment', kind: 'PRODUCT', description: 'Computers, networking and peripherals.', unit: 'unit' },
      { name: 'Furniture and fittings', category: 'Furniture', kind: 'PRODUCT', description: 'Desks, chairs and office furniture.', unit: 'unit' },
      { name: 'Cleaning and sanitation services', category: 'Facilities', kind: 'SERVICE', description: 'Routine cleaning and sanitation.', unit: 'month' },
      { name: 'Vehicle maintenance and fuel', category: 'Transport', kind: 'SERVICE', description: 'Fleet servicing, repairs and fuel.', unit: 'month' },
      { name: 'Professional consultancy', category: 'Professional services', kind: 'SERVICE', description: 'Technical or advisory consultancy.', unit: 'day' },
    ],
    templates: [
      { name: 'Procurement requisition', description: 'Capture a requirement for internal approval before sourcing.', workflow: 'PROCUREMENT_REQUISITION', lineItems: [{ description: 'Stationery and office consumables', unit: 'lot' }, { description: 'ICT equipment', unit: 'unit' }], defaultNotes: 'All items require approval before an RFQ is issued to suppliers.', defaultTerms: commonTerms },
      { name: 'Tender response evaluation', description: 'Compare supplier responses against a published requirement.', workflow: 'TENDER_EVALUATION', lineItems: [{ description: 'Professional consultancy', unit: 'day' }, { description: 'ICT equipment', unit: 'unit' }], defaultNotes: 'Award is subject to budget availability and approval sign-off.', defaultTerms: commonTerms },
    ],
  },
  ngo: {
    services: [
      { name: 'Programme supplies', category: 'Programme delivery', kind: 'PRODUCT', description: 'Consumables and materials for programme delivery.', unit: 'lot' },
      { name: 'Field transport and logistics', category: 'Logistics', kind: 'SERVICE', description: 'Vehicle hire, fuel and field logistics.', unit: 'month' },
      { name: 'Training and workshops', category: 'Capacity building', kind: 'SERVICE', description: 'Facilitated training sessions and venues.', unit: 'session' },
      { name: 'Monitoring and evaluation', category: 'Professional services', kind: 'SERVICE', description: 'Independent M&E support.', unit: 'assignment' },
      { name: 'Visibility and communications', category: 'Communications', kind: 'SERVICE', description: 'Printing, branding and outreach materials.', unit: 'campaign' },
    ],
    templates: [
      { name: 'Programme procurement requisition', description: 'Requisition donor-funded programme purchases.', workflow: 'PROCUREMENT_REQUISITION', lineItems: [{ description: 'Programme supplies', unit: 'lot' }, { description: 'Field transport and logistics', unit: 'month' }], defaultNotes: 'Purchases must be charged to an approved budget line.', defaultTerms: commonTerms },
      { name: 'Service engagement', description: 'Engage a consultant or service provider.', workflow: 'SERVICE_ENGAGEMENT', lineItems: [{ description: 'Monitoring and evaluation', unit: 'assignment' }, { description: 'Training and workshops', unit: 'session' }], defaultNotes: 'Deliverables follow the terms of reference attached to this request.', defaultTerms: commonTerms },
    ],
  },
  university: {
    services: [
      { name: 'Laboratory consumables', category: 'Laboratory', kind: 'PRODUCT', description: 'Reagents, glassware and lab consumables.', unit: 'lot' },
      { name: 'Library books and journals', category: 'Library', kind: 'PRODUCT', description: 'Textbooks, journals and e-resources.', unit: 'item' },
      { name: 'IT and teaching equipment', category: 'ICT & equipment', kind: 'PRODUCT', description: 'Computers, projectors and lab equipment.', unit: 'unit' },
      { name: 'Research services', category: 'Research', kind: 'SERVICE', description: 'Fieldwork, analysis and research support.', unit: 'project' },
      { name: 'Campus maintenance', category: 'Facilities', kind: 'SERVICE', description: 'Repairs and grounds maintenance.', unit: 'month' },
    ],
    templates: [
      { name: 'Departmental requisition', description: 'Request supplies for a department or faculty.', workflow: 'PROCUREMENT_REQUISITION', lineItems: [{ description: 'Laboratory consumables', unit: 'lot' }, { description: 'Library books and journals', unit: 'item' }], defaultNotes: 'Requisitions are charged to the department budget line.', defaultTerms: commonTerms },
      { name: 'Research procurement', description: 'Procure equipment and services for a research project.', workflow: 'PROJECT_SCOPE', lineItems: [{ description: 'IT and teaching equipment', unit: 'unit' }, { description: 'Research services', unit: 'project' }], defaultNotes: 'Spending must be within the approved grant allocation.', defaultTerms: commonTerms },
    ],
  },
  school: {
    services: [
      { name: 'Books and learning materials', category: 'Learning materials', kind: 'PRODUCT', description: 'Textbooks, exercise books and teaching aids.', unit: 'item' },
      { name: 'Stationery and exam supplies', category: 'Stationery', kind: 'PRODUCT', description: 'Paper, printing and examination consumables.', unit: 'lot' },
      { name: 'Furniture and fittings', category: 'Furniture', kind: 'PRODUCT', description: 'Desks, chairs and classroom furniture.', unit: 'unit' },
      { name: 'Catering and food supplies', category: 'Catering', kind: 'PRODUCT', description: 'Food and catering supplies.', unit: 'term' },
      { name: 'Grounds and maintenance', category: 'Facilities', kind: 'SERVICE', description: 'Repairs, cleaning and grounds work.', unit: 'month' },
    ],
    templates: [
      { name: 'School requisition', description: 'Request term supplies for a school.', workflow: 'PROCUREMENT_REQUISITION', lineItems: [{ description: 'Books and learning materials', unit: 'item' }, { description: 'Stationery and exam supplies', unit: 'lot' }], defaultNotes: 'Requests are consolidated per term before sourcing.', defaultTerms: commonTerms },
      { name: 'Facilities request', description: 'Request repairs or maintenance work.', workflow: 'SERVICE_ENGAGEMENT', lineItems: [{ description: 'Grounds and maintenance', unit: 'month' }, { description: 'Furniture and fittings', unit: 'unit' }], defaultNotes: 'Work is scheduled subject to budget availability.', defaultTerms: commonTerms },
    ],
  },
  hospital: {
    services: [
      { name: 'Pharmaceuticals and drugs', category: 'Pharmacy', kind: 'PRODUCT', description: 'Licensed medicines and pharmaceutical stock.', unit: 'lot' },
      { name: 'Medical consumables', category: 'Medical supplies', kind: 'PRODUCT', description: 'Gloves, syringes, dressings and disposables.', unit: 'lot' },
      { name: 'Laboratory reagents', category: 'Laboratory', kind: 'PRODUCT', description: 'Diagnostic reagents and lab consumables.', unit: 'lot' },
      { name: 'Medical equipment maintenance', category: 'Biomedical', kind: 'SERVICE', description: 'Servicing and repair of medical devices.', unit: 'visit' },
      { name: 'Waste management', category: 'Facilities', kind: 'SERVICE', description: 'Clinical waste collection and disposal.', unit: 'month' },
    ],
    templates: [
      { name: 'Clinical requisition', description: 'Request medicines and consumables for a department.', workflow: 'PROCUREMENT_REQUISITION', lineItems: [{ description: 'Pharmaceuticals and drugs', unit: 'lot' }, { description: 'Medical consumables', unit: 'lot' }], defaultNotes: 'Requests require clinical and budget approval before sourcing.', defaultTerms: commonTerms },
      { name: 'Equipment service request', description: 'Request servicing or repair of medical equipment.', workflow: 'SERVICE_ENGAGEMENT', lineItems: [{ description: 'Medical equipment maintenance', unit: 'visit' }, { description: 'Laboratory reagents', unit: 'lot' }], defaultNotes: 'Service is scheduled with the approved biomedical vendor.', defaultTerms: commonTerms },
    ],
  },
  // The eight packs added from docs/marketplace/INDUSTRY_COVERAGE_AUDIT.md §5.
  // Written to the same shape as the rest: five services, two templates, no
  // defaultPrice so each workspace owner sets their own.
  movers: {
    services: [
      { name: 'Survey and move quote', category: 'Planning & visits', kind: 'SERVICE', description: 'Visit the premises, assess access and volume, and prepare the move plan.', unit: 'visit' },
      { name: 'Packing service', category: 'Packing', kind: 'SERVICE', description: 'Professional packing of household or office goods, per room or area.', unit: 'room' },
      { name: 'Loading and transport', category: 'Transport', kind: 'SERVICE', description: 'Loading, transport, and offloading between the agreed addresses.', unit: 'trip' },
      { name: 'Packing materials', category: 'Materials', kind: 'PRODUCT', description: 'Cartons, wrap, tape, and protective materials supplied for the move.', unit: 'item' },
      { name: 'Unpacking and placement', category: 'Packing', kind: 'SERVICE', description: 'Unpack and place items at the destination as agreed.', unit: 'room' },
    ],
    templates: [
      { name: 'House move', description: 'Quote a residential move with packing and transport.', workflow: 'SITE_VISIT', lineItems: [{ description: 'Survey and move quote', unit: 'visit' }, { description: 'Packing service', unit: 'room' }, { description: 'Loading and transport', unit: 'trip' }, { description: 'Packing materials', unit: 'item' }], defaultNotes: 'The quote assumes the room count, floor level, and access described at survey. Parking or access restrictions at either address may change the transport charge.', defaultTerms: commonTerms },
      { name: 'Office relocation', description: 'Quote a commercial move with out-of-hours loading.', workflow: 'PROJECT_SCOPE', lineItems: [{ description: 'Survey and move quote', unit: 'visit' }, { description: 'Packing service', unit: 'room' }, { description: 'Loading and transport', unit: 'trip' }, { description: 'Unpacking and placement', unit: 'room' }], defaultNotes: 'Weekend or after-hours loading is charged at the rate stated in this quote. IT equipment and safes are quoted separately unless listed.', defaultTerms: commonTerms },
    ],
  },
  transport: {
    services: [
      { name: 'Trip charge', category: 'Transport', kind: 'SERVICE', description: 'Vehicle and driver for the agreed route.', unit: 'trip' },
      { name: 'Tonnage or volume charge', category: 'Transport', kind: 'SERVICE', description: 'Carriage charged by weight or volume carried.', unit: 'tonne' },
      { name: 'Loading and offloading labour', category: 'Handling', kind: 'SERVICE', description: 'Manual loading or offloading at either end.', unit: 'crew' },
      { name: 'Fuel surcharge', category: 'Surcharges', kind: 'SERVICE', description: 'Fuel adjustment applied to the transport charge.', unit: 'trip' },
      { name: 'Waiting time', category: 'Surcharges', kind: 'SERVICE', description: 'Charge for time held beyond the agreed loading window.', unit: 'hour' },
    ],
    templates: [
      { name: 'Single trip', description: 'Quote one movement between two points.', workflow: 'SERVICE_ENGAGEMENT', lineItems: [{ description: 'Trip charge', unit: 'trip' }, { description: 'Loading and offloading labour', unit: 'crew' }, { description: 'Fuel surcharge', unit: 'trip' }], defaultNotes: 'The quote assumes unrestricted access at both addresses and loading within the agreed window.', defaultTerms: commonTerms },
      { name: 'Bulk haulage', description: 'Quote carriage by weight with handling.', workflow: 'PROJECT_SCOPE', lineItems: [{ description: 'Tonnage or volume charge', unit: 'tonne' }, { description: 'Loading and offloading labour', unit: 'crew' }, { description: 'Waiting time', unit: 'hour' }], defaultNotes: 'Weight is confirmed at the weighbridge. Charges are based on the greater of declared or actual weight.', defaultTerms: commonTerms },
    ],
  },
  courier: {
    services: [
      { name: 'Same-day delivery', category: 'Delivery', kind: 'SERVICE', description: 'Collection and delivery within the same day, per parcel.', unit: 'parcel' },
      { name: 'Standard delivery', category: 'Delivery', kind: 'SERVICE', description: 'Next-day or scheduled delivery, per parcel.', unit: 'parcel' },
      { name: 'Weight or size surcharge', category: 'Surcharges', kind: 'SERVICE', description: 'Additional charge for parcels above the standard weight or size.', unit: 'parcel' },
      { name: 'Cash-on-delivery handling', category: 'Surcharges', kind: 'SERVICE', description: 'Collection and remittance of payment on delivery.', unit: 'parcel' },
      { name: 'Packaging', category: 'Materials', kind: 'PRODUCT', description: 'Envelopes, boxes, and protective packaging.', unit: 'item' },
    ],
    templates: [
      { name: 'Parcel run', description: 'Quote a batch of same-day deliveries.', workflow: 'SERVICE_ENGAGEMENT', lineItems: [{ description: 'Same-day delivery', unit: 'parcel' }, { description: 'Weight or size surcharge', unit: 'parcel' }, { description: 'Packaging', unit: 'item' }], defaultNotes: 'Charges assume deliveries within the stated zones. Addresses outside those zones are requoted.', defaultTerms: commonTerms },
      { name: 'Contract deliveries', description: 'Quote a recurring delivery volume.', workflow: 'SERVICE_ENGAGEMENT', lineItems: [{ description: 'Standard delivery', unit: 'parcel' }, { description: 'Weight or size surcharge', unit: 'parcel' }], defaultNotes: 'The quoted rate applies to the agreed monthly volume. Volumes above that may be renegotiated.', defaultTerms: commonTerms },
    ],
  },
  freight: {
    services: [
      { name: 'Freight charge', category: 'Freight', kind: 'SERVICE', description: 'Ocean or air freight for the shipment, per container or per chargeable weight.', unit: 'shipment' },
      { name: 'Clearing and documentation', category: 'Clearing', kind: 'SERVICE', description: 'Entry lodgement, duty processing, and release of the shipment.', unit: 'shipment' },
      { name: 'Import duty and taxes', category: 'Statutory', kind: 'SERVICE', description: 'Duty and VAT payable on the shipment, passed through at cost.', unit: 'shipment' },
      { name: 'Port and terminal charges', category: 'Statutory', kind: 'SERVICE', description: 'Terminal handling, storage, and port levies.', unit: 'shipment' },
      { name: 'Inland transport to door', category: 'Transport', kind: 'SERVICE', description: 'Movement from the port or airport to the delivery address.', unit: 'trip' },
    ],
    templates: [
      { name: 'Container import', description: 'Quote a full import from port to door.', workflow: 'PROJECT_SCOPE', lineItems: [{ description: 'Freight charge', unit: 'shipment' }, { description: 'Clearing and documentation', unit: 'shipment' }, { description: 'Import duty and taxes', unit: 'shipment' }, { description: 'Port and terminal charges', unit: 'shipment' }, { description: 'Inland transport to door', unit: 'trip' }], defaultNotes: 'Duty and VAT are estimated at the rates in force on the quote date and are passed through at cost. The final figure is confirmed on entry.', defaultTerms: commonTerms },
      { name: 'Airfreight express', description: 'Quote an urgent air shipment.', workflow: 'PROJECT_SCOPE', lineItems: [{ description: 'Freight charge', unit: 'shipment' }, { description: 'Clearing and documentation', unit: 'shipment' }, { description: 'Inland transport to door', unit: 'trip' }], defaultNotes: 'Airfreight is charged on chargeable weight, being the greater of actual or volumetric weight.', defaultTerms: commonTerms },
    ],
  },
  healthcare: {
    services: [
      { name: 'Consultation', category: 'Clinical services', kind: 'SERVICE', description: 'Professional consultation with the patient.', unit: 'session' },
      { name: 'Procedure or treatment', category: 'Clinical services', kind: 'SERVICE', description: 'The agreed procedure or course of treatment.', unit: 'procedure' },
      { name: 'Diagnostics and tests', category: 'Diagnostics', kind: 'SERVICE', description: 'Laboratory or imaging investigations included in the plan.', unit: 'test' },
      { name: 'Medication and consumables', category: 'Materials', kind: 'PRODUCT', description: 'Medicines and consumables supplied as part of the treatment.', unit: 'item' },
      { name: 'Home or outreach visit', category: 'Outreach', kind: 'SERVICE', description: 'Attendance at the patient’s home or an outreach site.', unit: 'visit' },
    ],
    templates: [
      { name: 'Outpatient episode', description: 'Quote a consultation with investigations and medication.', workflow: 'SERVICE_ENGAGEMENT', lineItems: [{ description: 'Consultation', unit: 'session' }, { description: 'Diagnostics and tests', unit: 'test' }, { description: 'Medication and consumables', unit: 'item' }], defaultNotes: 'This quote covers the items listed. Further investigations or treatment will be quoted before they proceed.', defaultTerms: commonTerms },
      { name: 'Home care visit', description: 'Quote a home visit with treatment.', workflow: 'SITE_VISIT', lineItems: [{ description: 'Home or outreach visit', unit: 'visit' }, { description: 'Procedure or treatment', unit: 'procedure' }, { description: 'Medication and consumables', unit: 'item' }], defaultNotes: 'Travel is included within the stated area. Visits outside it are quoted separately.', defaultTerms: commonTerms },
    ],
  },
  water: {
    services: [
      { name: 'Site survey and hydrogeological assessment', category: 'Planning & visits', kind: 'SERVICE', description: 'Assess the site and recommend a water solution.', unit: 'visit' },
      { name: 'Drilling and installation', category: 'Installation', kind: 'SERVICE', description: 'Drilling, casing, and installation of the water system.', unit: 'job' },
      { name: 'Pumps and equipment', category: 'Equipment', kind: 'PRODUCT', description: 'Pumps, tanks, and fittings supplied for the installation.', unit: 'item' },
      { name: 'Water treatment and testing', category: 'Treatment', kind: 'SERVICE', description: 'Treatment installation and water quality testing.', unit: 'job' },
      { name: 'Service and maintenance', category: 'Maintenance', kind: 'SERVICE', description: 'Scheduled servicing of the installed system.', unit: 'visit' },
    ],
    templates: [
      { name: 'Borehole installation', description: 'Quote survey, drilling, and equipment.', workflow: 'SITE_VISIT', lineItems: [{ description: 'Site survey and hydrogeological assessment', unit: 'visit' }, { description: 'Drilling and installation', unit: 'job' }, { description: 'Pumps and equipment', unit: 'item' }, { description: 'Water treatment and testing', unit: 'job' }], defaultNotes: 'Drilling depth is estimated from the survey. Actual depth and ground conditions encountered may change the final cost.', defaultTerms: commonTerms },
      { name: 'System servicing', description: 'Quote scheduled maintenance.', workflow: 'SERVICE_ENGAGEMENT', lineItems: [{ description: 'Service and maintenance', unit: 'visit' }, { description: 'Pumps and equipment', unit: 'item' }], defaultNotes: 'Parts are quoted separately when replacement is required.', defaultTerms: commonTerms },
    ],
  },
  creative: {
    services: [
      { name: 'Discovery and creative brief', category: 'Planning', kind: 'SERVICE', description: 'Workshop the brief and agree the creative direction.', unit: 'session' },
      { name: 'Design concept', category: 'Design', kind: 'SERVICE', description: 'Develop and present the agreed design concepts.', unit: 'concept' },
      { name: 'Production artwork', category: 'Design', kind: 'SERVICE', description: 'Finalise artwork ready for print or publishing.', unit: 'item' },
      { name: 'Content production', category: 'Production', kind: 'SERVICE', description: 'Photography, video, or copy produced for the campaign.', unit: 'item' },
      { name: 'Revisions', category: 'Design', kind: 'SERVICE', description: 'Additional revision rounds beyond those included.', unit: 'round' },
    ],
    templates: [
      { name: 'Brand identity', description: 'Quote discovery, concepts, and artwork.', workflow: 'PROJECT_SCOPE', lineItems: [{ description: 'Discovery and creative brief', unit: 'session' }, { description: 'Design concept', unit: 'concept' }, { description: 'Production artwork', unit: 'item' }], defaultNotes: 'Two concept directions and two revision rounds are included. Further rounds are charged at the rate in this quote.', defaultTerms: commonTerms },
      { name: 'Campaign content', description: 'Quote content production for a campaign.', workflow: 'PROJECT_SCOPE', lineItems: [{ description: 'Discovery and creative brief', unit: 'session' }, { description: 'Content production', unit: 'item' }, { description: 'Revisions', unit: 'round' }], defaultNotes: 'Usage rights cover the agreed media and period. Extended usage is licensed separately.', defaultTerms: commonTerms },
    ],
  },
  security: {
    services: [
      { name: 'Guarding (day shift)', category: 'Manpower', kind: 'SERVICE', description: 'Trained guard on site for the agreed day shift.', unit: 'shift' },
      { name: 'Guarding (night shift)', category: 'Manpower', kind: 'SERVICE', description: 'Trained guard on site for the agreed night shift.', unit: 'shift' },
      { name: 'Alarm or CCTV installation', category: 'Systems', kind: 'SERVICE', description: 'Supply and install the agreed security system.', unit: 'job' },
      { name: 'Monitoring subscription', category: 'Systems', kind: 'SERVICE', description: 'Alarm monitoring and response for the agreed period.', unit: 'month' },
      { name: 'Equipment and fittings', category: 'Equipment', kind: 'PRODUCT', description: 'Cameras, sensors, and fittings supplied for the installation.', unit: 'item' },
    ],
    templates: [
      { name: 'Guarding contract', description: 'Quote a recurring guarding deployment.', workflow: 'SERVICE_ENGAGEMENT', lineItems: [{ description: 'Guarding (day shift)', unit: 'shift' }, { description: 'Guarding (night shift)', unit: 'shift' }], defaultNotes: 'Rates assume the guard count and shift pattern stated. Public holiday cover is charged at the stated rate.', defaultTerms: commonTerms },
      { name: 'System installation', description: 'Quote an installation with monitoring.', workflow: 'SITE_VISIT', lineItems: [{ description: 'Alarm or CCTV installation', unit: 'job' }, { description: 'Equipment and fittings', unit: 'item' }, { description: 'Monitoring subscription', unit: 'month' }], defaultNotes: 'The installation assumes the site layout described at survey. Additional cabling is quoted separately.', defaultTerms: commonTerms },
    ],
  },
  professional_services: {
    services: [
      { name: 'Discovery and scoping', category: 'Planning', kind: 'SERVICE', description: 'Meet the client, agree the objectives, and define the engagement.', unit: 'session' },
      { name: 'Advisory time', category: 'Professional time', kind: 'SERVICE', description: 'Professional time charged at the agreed hourly rate.', unit: 'hour' },
      { name: 'Report or deliverable', category: 'Deliverables', kind: 'SERVICE', description: 'The agreed written output or work product.', unit: 'item' },
      { name: 'Statutory or filing fees', category: 'Disbursements', kind: 'PRODUCT', description: 'Fees payable to a regulator or third party, passed through at cost.', unit: 'item' },
      { name: 'Follow-up support', category: 'Support', kind: 'SERVICE', description: 'Post-engagement support within the agreed period.', unit: 'hour' },
    ],
    templates: [
      { name: 'Advisory engagement', description: 'Quote advisory time with a written deliverable.', workflow: 'SERVICE_ENGAGEMENT', lineItems: [{ description: 'Discovery and scoping', unit: 'session' }, { description: 'Advisory time', unit: 'hour' }, { description: 'Report or deliverable', unit: 'item' }], defaultNotes: 'This engagement covers the scope agreed at scoping. Work outside that scope is quoted separately.', defaultTerms: commonTerms },
      { name: 'Compliance filing', description: 'Quote a filing with its statutory disbursements.', workflow: 'PROJECT_SCOPE', lineItems: [{ description: 'Advisory time', unit: 'hour' }, { description: 'Statutory or filing fees', unit: 'item' }, { description: 'Follow-up support', unit: 'hour' }], defaultNotes: 'Statutory fees are passed through at cost and may change if the regulator revises them.', defaultTerms: commonTerms },
    ],
  },
  industrial: {
    services: [
      { name: 'Site assessment and specifications', category: 'Planning & visits', kind: 'SERVICE', description: 'Inspect the site and agree the technical specifications.', unit: 'visit' },
      { name: 'Fabrication and machining', category: 'Production', kind: 'SERVICE', description: 'Fabricate, weld, or machine the agreed component or structure.', unit: 'job' },
      { name: 'Installation and commissioning', category: 'Installation', kind: 'SERVICE', description: 'Install the works and commission them on site.', unit: 'job' },
      { name: 'Raw materials and components', category: 'Materials', kind: 'PRODUCT', description: 'Steel, plate, and bought-in components for the works.', unit: 'item' },
      { name: 'Servicing and maintenance', category: 'Maintenance', kind: 'SERVICE', description: 'Scheduled servicing of the installed equipment.', unit: 'visit' },
    ],
    templates: [
      { name: 'Fabrication job', description: 'Quote fabrication, materials, and installation.', workflow: 'PROJECT_SCOPE', lineItems: [{ description: 'Site assessment and specifications', unit: 'visit' }, { description: 'Fabrication and machining', unit: 'job' }, { description: 'Raw materials and components', unit: 'item' }, { description: 'Installation and commissioning', unit: 'job' }], defaultNotes: 'The quote assumes the specifications and drawings agreed at assessment. Drawing revisions may change the price.', defaultTerms: commonTerms },
      { name: 'Equipment servicing', description: 'Quote scheduled servicing and parts.', workflow: 'SERVICE_ENGAGEMENT', lineItems: [{ description: 'Servicing and maintenance', unit: 'visit' }, { description: 'Raw materials and components', unit: 'item' }], defaultNotes: 'Parts are quoted separately when replacement is required.', defaultTerms: commonTerms },
    ],
  },
  agriculture: {
    services: [
      { name: 'Inputs and seedlings', category: 'Inputs', kind: 'PRODUCT', description: 'Seed, fertiliser, or other agreed farming inputs.', unit: 'item' },
      { name: 'Land preparation', category: 'Field work', kind: 'SERVICE', description: 'Ploughing, harrowing, or clearing as agreed.', unit: 'acre' },
      { name: 'Planting and crop care', category: 'Field work', kind: 'SERVICE', description: 'Planting, weeding, and crop care for the agreed area.', unit: 'acre' },
      { name: 'Irrigation installation', category: 'Infrastructure', kind: 'SERVICE', description: 'Install or service the agreed irrigation system.', unit: 'job' },
      { name: 'Harvesting and delivery', category: 'Field work', kind: 'SERVICE', description: 'Harvest, pack, and deliver the crop as agreed.', unit: 'acre' },
    ],
    templates: [
      { name: 'Crop season', description: 'Quote a full season of inputs and field work.', workflow: 'PROJECT_SCOPE', lineItems: [{ description: 'Inputs and seedlings', unit: 'item' }, { description: 'Land preparation', unit: 'acre' }, { description: 'Planting and crop care', unit: 'acre' }, { description: 'Harvesting and delivery', unit: 'acre' }], defaultNotes: 'The quote assumes the acreage stated. Yield depends on weather, which is outside the supplier’s control.', defaultTerms: commonTerms },
      { name: 'Irrigation contract', description: 'Quote installation and servicing of irrigation.', workflow: 'SITE_VISIT', lineItems: [{ description: 'Irrigation installation', unit: 'job' }, { description: 'Inputs and seedlings', unit: 'item' }], defaultNotes: 'The quote assumes the water source and field layout described at survey.', defaultTerms: commonTerms },
    ],
  },
}

const generalPack: IndustryPack = {
  services: [
    { name: 'Discovery or assessment', category: 'Planning', kind: 'SERVICE', description: 'Initial meeting or assessment.', unit: 'session' },
    { name: 'Professional service', category: 'Services', kind: 'SERVICE', description: 'Describe the service and deliverable.', unit: 'hour' },
    { name: 'Project deliverable', category: 'Deliverables', kind: 'SERVICE', description: 'A defined project output.', unit: 'item' },
    { name: 'Materials or expenses', category: 'Materials & expenses', kind: 'PRODUCT', description: 'Materials or agreed project expenses.', unit: 'item' },
  ],
  templates: [
    { name: 'Service engagement', description: 'Quote a professional service with clear deliverables.', workflow: 'SERVICE_ENGAGEMENT', lineItems: [{ description: 'Discovery or assessment', unit: 'session' }, { description: 'Professional service', unit: 'hour' }, { description: 'Project deliverable', unit: 'item' }], defaultNotes: 'Deliverables and timing follow the scope listed in this quote.', defaultTerms: commonTerms },
    { name: 'Fixed-scope project', description: 'Break a project into scoped deliverables.', workflow: 'PROJECT_SCOPE', lineItems: [{ description: 'Project deliverable', unit: 'item' }, { description: 'Professional service', unit: 'hour' }, { description: 'Materials or expenses', unit: 'item' }], defaultNotes: 'Work outside this scope will be quoted separately for approval.', defaultTerms: commonTerms },
  ],
}

export function getLegacyIndustryPackDefinitions(): IndustryPackDefinition[] {
  return packMetadata.map((metadata) => ({ ...metadata, ...packs[metadata.slug] }))
}

/**
 * Fallback matcher used when the database lookup is unavailable. Scores every
 * pack through the same pure matcher the resolver uses, so behaviour is identical
 * whether packs come from Postgres or from this file.
 */
function getFallbackIndustryPack(businessType: string | null | undefined): IndustryPack {
  const definitions = getLegacyIndustryPackDefinitions()
  const match = matchIndustryPack(businessType ?? '', definitions)
  return match ? packs[match.pack.slug] : generalPack
}

type IndustryPackResolver = (businessType: string | null | undefined) => Promise<IndustryPack | null | undefined>
let industryPackResolver: IndustryPackResolver | null = null

export function setIndustryPackResolver(resolver: IndustryPackResolver) {
  industryPackResolver = resolver
}

export async function getIndustryPack(businessType: string | null | undefined): Promise<IndustryPack> {
  if (industryPackResolver) {
    try {
      const pack = await industryPackResolver(businessType)
      if (pack) return pack
      if (pack === null) return generalPack
    } catch (error) {
      console.error('[industry-packs] Database lookup failed; using the built-in fallback.', error instanceof Error ? error.message : 'Unknown error')
    }
  }
  return getFallbackIndustryPack(businessType)
}

export type CatalogueCategoryOption = {
  name: string
  kinds: Array<'SERVICE' | 'PRODUCT'>
  /**
   * A category that belongs to another industry pack but is still used by an item in
   * this business (left over from a business-type change). It is offered only so that
   * item still shows the category it is filed under — the server refuses a foreign pack
   * category on every save, new or existing, so the form must make the user pick one of
   * the business's own categories instead.
   */
  stale?: true
}

/**
 * The catalogue categories that belong to a business's industry, in the order the pack
 * defines them. A business may only file its services and products under these — that is
 * what stops a bookshop's "Textbooks" or a cleaner's "Cleaning services" from appearing
 * inside an unrelated business's catalogue.
 */
export function catalogueCategoriesForPack(pack: IndustryPack | null | undefined): CatalogueCategoryOption[] {
  if (!pack) return []
  const byName = new Map<string, Set<'SERVICE' | 'PRODUCT'>>()
  for (const item of pack.services) {
    const name = String(item?.category ?? '').trim()
    if (!name) continue
    const kind = item.kind === 'PRODUCT' ? 'PRODUCT' : 'SERVICE'
    if (!byName.has(name)) byName.set(name, new Set())
    byName.get(name)!.add(kind)
  }
  return [...byName.entries()].map(([name, kinds]) => ({ name, kinds: [...kinds] }))
}

/**
 * The pack as a new workspace is seeded: the services and templates, minus the
 * catalogue-only shelf entries (a PRODUCT starter that exists only so its category is
 * offered by catalogueCategoriesForPack). A shelf entry is not a starter item the
 * customer sees in their price book.
 */
export function seedableIndustryPack(pack: IndustryPack): IndustryPack {
  return { services: pack.services.filter((item) => !item.catalogueOnly), templates: pack.templates }
}

export type CatalogueCategoryCheck =
  | { ok: true; category: string }
  | { ok: false; message: string }

const catalogueCategoryKey = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ')

/** The pack a business gets when it has no recognisable business type: the generic pack. */
export function genericIndustryPack(): IndustryPack {
  return generalPack
}

/**
 * The categories a business may file items under, as the editor shows them: the
 * categories of its industry pack (and the kind each accepts), plus any category its
 * items already use so legacy records stay editable. A category that belongs to a
 * different industry pack is flagged `stale` instead of being dropped: it stays visible
 * so an item left under it can be recognised, and the form tells the user to pick one
 * of the business's own categories (the save itself is refused either way).
 */
export function catalogueCategoryOptions(pack: IndustryPack | null | undefined, existingCategories: string[] = []): CatalogueCategoryOption[] {
  const own = catalogueCategoriesForPack(pack)
  const options: CatalogueCategoryOption[] = own.map((option) => ({ name: option.name, kinds: [...option.kinds] }))
  for (const name of existingCategories) {
    const label = String(name ?? '').trim()
    if (!label || own.some((option) => catalogueCategoryKey(option.name) === catalogueCategoryKey(label))) continue
    if (options.some((option) => catalogueCategoryKey(option.name) === catalogueCategoryKey(label))) continue
    options.push({ name: label, kinds: ['SERVICE', 'PRODUCT'], ...(foreignPackCategory(label) ? { stale: true as const } : {}) })
  }
  return options
}

/**
 * Check a catalogue category against the categories the pack allows. Matching is
 * case- and whitespace-insensitive and returns the pack's own spelling, so "textbooks"
 * is saved as "Textbooks". With `existingCategories` the category is also accepted when
 * the business already has items filed under it — that keeps records created before the
 * category rules (or before a business type change) editable and importable.
 */
export function checkCatalogueCategory(
  pack: IndustryPack | null | undefined,
  rawCategory: string | null | undefined,
  options: { kind?: string | null; existingCategories?: string[]; businessTypeMissing?: boolean } = {},
): CatalogueCategoryCheck {
  const wanted = String(rawCategory ?? '').trim().replace(/\s+/g, ' ')
  if (!wanted) return { ok: false, message: 'Choose a category for this item.' }
  // A business that never chose a business type cannot have a catalogue category: say so
  // instead of listing the generic categories or pretending the category is foreign.
  if (options.businessTypeMissing) return { ok: false, message: 'Choose your business type in Settings first, so we know which catalogue categories to offer.' }
  const packCategories = catalogueCategoriesForPack(pack)
  const names = packCategories.map((option) => option.name)
  const kind = options.kind === 'PRODUCT' ? 'PRODUCT' : options.kind === 'SERVICE' ? 'SERVICE' : null
  const key = catalogueCategoryKey(wanted)
  // Exact match first.
  for (const name of names) {
    if (catalogueCategoryKey(name) === key) {
      const allowedKinds = packCategories.find((option) => option.name === name)?.kinds ?? []
      if (kind && allowedKinds.length > 0 && !allowedKinds.includes(kind)) {
        const other = kind === 'PRODUCT' ? 'services' : 'products'
        return { ok: false, message: `“${name}” is a category for ${other}, not ${kind === 'PRODUCT' ? 'products' : 'services'}. Pick a category that fits this ${kind === 'PRODUCT' ? 'product' : 'service'}.` }
      }
      return { ok: true, category: name }
    }
  }
  // A category that belongs to a *different* industry pack is always refused, even if
  // the business happens to have items filed under it from before.
  if (foreignPackCategory(wanted)) return { ok: false, message: notInPackMessage(packCategories) }
  const existing = options.existingCategories ?? []
  const kept = existing.find((name) => catalogueCategoryKey(name) === key)
  if (kept) return { ok: true, category: kept }
  return { ok: false, message: notInPackMessage(packCategories) }
}

/** The pack category names are all drawn from this fixed set; a name that exists only in
 * other packs (and not in the business's own) is foreign. */
function foreignPackCategory(wanted: string): boolean {
  const key = catalogueCategoryKey(wanted)
  for (const metadata of packMetadata) {
    const pack = packs[metadata.slug]
    if (!pack) continue
    if (pack.services.some((item) => catalogueCategoryKey(item.category) === key)) return true
  }
  return generalPack.services.some((item) => catalogueCategoryKey(item.category) === key)
}

function notInPackMessage(packCategories: CatalogueCategoryOption[]): string {
  const names = packCategories.map((option) => option.name)
  return names.length
    ? `That category does not belong to your business type. Use one of your catalogue categories: ${names.join(', ')}.`
    : 'That category does not belong to your business type.'
}
